import { adbRecovery } from '../emulator/adbRecovery'
import { ipcMain } from 'electron'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import type { ScreenAckMessage, ScreenStateMessage } from '@shared/types'
import { msg } from '../locale'
import { clipboardPaste } from './clipboard'
import { refreshClipboardBinding } from './clipboardBridge'
import { chunkUtf8, injectInput, validateInputRequest, type InjectContext } from './control'
import { destroySession } from './lifecycle'
import { sendResync } from './media'
import { runAdb, wakeDeviceScreen } from './proc'
import { ensureSession } from './session'
import { cancelRecovery } from './recovery'
import { ACK_STALL_MS, type ManagerContext } from './types'

export const registerIpc = (ctx: ManagerContext): void => {
  ipcMain.handle(
    IPC_CHANNELS.screenActivate,
    async (event, raw: unknown): Promise<ScreenStateMessage | null> => {
      adbRecovery.assertOpen()
      if (!ctx.deps.isMainSender(event.sender)) throw new Error(msg('screenUnregisteredWindow'))
      if (typeof raw !== 'object' || raw === null) throw new Error(msg('activateInvalidPayload'))
      const value = raw as Record<string, unknown>
      const id = value['id']
      const viewToken = value['viewToken']
      if (id !== null && typeof id !== 'string') throw new Error(msg('activateInvalidId'))
      if (typeof viewToken !== 'string' || viewToken.length === 0) {
        throw new Error(msg('activateInvalidViewToken'))
      }
      const previous = ctx.active && ctx.sessions.get(ctx.active.deviceId)
      if (previous) cancelRecovery(previous)
      if (id === null) {
        ctx.active = null
        refreshClipboardBinding(ctx)
        ctx.refreshScreenProtection()
        return null
      }
      const session = ctx.sessions.get(id)
      ctx.active = { deviceId: id, viewToken }
      refreshClipboardBinding(ctx)
      ctx.refreshScreenProtection()
      // 无线熄屏治理（2026-11-10 调查）：打开视图即点亮屏幕——表面编码器熄屏零帧，
      // 不唤醒则画面冻结。仅无线 serial（含 `:`）；AVD/USB 不受影响。
      if (session && session.serial.includes(':')) {
        void wakeDeviceScreen(ctx.deps.runAdb ?? runAdb, ctx.deps.adbPath(), session.serial)
      }
      if (!session || session.state !== 'ready') {
        // 未就绪也登记：状态推送随后会到，renderer 按连接态渲染
        return session ? ctx.buildState(session) : null
      }
      // 激活即换绑视图：突发回放衔接（监听已由 renderer 先装好），seq 从回放起连续
      session.outbox = []
      session.resyncArmed = false
      sendResync(ctx, session, true)
      return { ...ctx.buildState(session), viewToken }
    }
  )

  ipcMain.handle(IPC_CHANNELS.screenRetry, async (event, raw: unknown): Promise<void> => {
    if (!ctx.deps.isMainSender(event.sender)) throw new Error(msg('screenUnregisteredWindow'))
    if (typeof raw !== 'object' || raw === null) throw new Error(msg('retryInvalidPayload'))
    const value = raw as Record<string, unknown>
    if (typeof value['id'] !== 'string' || typeof value['runId'] !== 'string') {
      throw new Error(msg('retryInvalidPayload'))
    }
    const session = ctx.sessions.get(value['id'])
    if (!session) throw new Error(msg('retryNoSession'))
    if (session.runId !== value['runId']) throw new Error(msg('retryGenerationStale'))
    // 重建保留当前绑定；清理期间发生的切换/退订仍由 activate 正常接管。
    await destroySession(ctx, value['id'], true)
    await ensureSession(ctx, {
      id: value['id'],
      runId: value['runId'],
      serial: session.serial,
      external: session.external || undefined
    })
  })

  ipcMain.handle(IPC_CHANNELS.screenAck, (event, raw: unknown): void => {
    // ACK 是纯流控回执：会话在拆除窗口（休眠/停止/切换视图）被销毁后，renderer
    // 迟到的 ACK 无任何副作用可撤销——静默忽略，不按错误收口（休眠冒烟实测）
    if (!ctx.deps.isMainSender(event.sender)) throw new Error(msg('screenUnregisteredWindow'))
    if (!ctx.active) return
    const session = ctx.sessions.get(ctx.active.deviceId)
    if (!session || session.state !== 'ready') return
    const ack = raw as Partial<ScreenAckMessage> | null
    if (
      !ack ||
      ack.viewToken !== ctx.active?.viewToken ||
      ack.generation !== session.generation ||
      !Number.isSafeInteger(ack.throughSeq) ||
      (ack.throughSeq as number) < 0 ||
      (ack.resync !== undefined && ack.resync !== true)
    ) {
      return // 旧代次/旧视图的 ACK 直接忽略
    }
    if ((ack.throughSeq as number) >= session.seq) return // seq 是下一待分配值，最后已发值至多 seq - 1
    if (ack.resync) {
      if (session.waitingResync) return // 等新配置期间合并重复请求
      // 接收端已丢弃依赖，重复回放同一拥堵 GOP 无法解困；从新配置/关键帧重建。
      session.cache.clearChain()
      session.outbox = []
      session.waitingResync = true
      sendResync(ctx, session, true)
      return
    }
    const advanced = session.outbox.some((packet) => packet.seq <= (ack.throughSeq as number))
    session.outbox = session.outbox.filter((packet) => packet.seq > (ack.throughSeq as number))
    const progress = session.recoveryProgress
    // 同一缓存链反复回放会重新进入发送窗，但没有新的视频进展。
    if (
      advanced &&
      (!progress || (ack.throughSeq as number) > progress.throughSeq) &&
      !session.waitingResync &&
      !session.recovery &&
      session.resetAttempts > 0
    ) {
      const now = Date.now()
      if (!progress || now - progress.lastAckAt > ACK_STALL_MS) {
        session.recoveryProgress = {
          since: now,
          lastAckAt: now,
          throughSeq: ack.throughSeq as number
        }
      } else if (now - progress.since >= ACK_STALL_MS) {
        session.resetAttempts = 0
        session.recoveryProgress = null
      } else {
        progress.lastAckAt = now
        progress.throughSeq = ack.throughSeq as number
      }
    }
    session.resyncArmed = true
  })

  ipcMain.handle(IPC_CHANNELS.screenInput, async (event, raw: unknown): Promise<void> => {
    // 与 ack 同理（评审 R5）：休眠/停止拆除窗口内 renderer 迟到的输入无副作用
    // 可达——静默丢弃，不按错误收口刷控制台。载荷校验仍拒绝伪造形态。
    if (!ctx.deps.isMainSender(event.sender)) throw new Error(msg('screenUnregisteredWindow'))
    if (!ctx.active) return
    const session = ctx.sessions.get(ctx.active.deviceId)
    if (!session || session.state !== 'ready') return
    const request = validateInputRequest(raw)
    if (!request) throw new Error(msg('inputInvalidPayload'))
    if (
      request.deviceId !== session.deviceId ||
      request.runId !== session.runId ||
      request.streamId !== session.streamId ||
      request.generation !== session.generation ||
      request.viewToken !== ctx.active?.viewToken
    ) {
      throw new Error(msg('inputStale'))
    }
    if (request.width !== session.format.width || request.height !== session.format.height) {
      throw new Error(msg('inputSizeMismatch'))
    }
    const writer = session.writer
    if (!writer) throw new Error(msg('inputControlUnavailable'))
    if (session.rotating) return
    const context: InjectContext = {
      writer,
      width: session.format.width,
      height: session.format.height,
      pressedPointers: session.pressedPointers,
      pressedKeys: session.pressedKeys,
      clipboardPaste: (content) => clipboardPaste(ctx, session, content),
      lockRotation: async () => {
        // scrcpy 会恢复原先的自动旋转；先同步冻结当前方向，手动切换才会保持。
        const result = await (ctx.deps.runAdb ?? runAdb)(
          ctx.deps.adbPath(),
          ['-s', session.serial, 'shell', 'wm', 'user-rotation', 'lock'],
          10_000
        )
        if (result.code !== 0) {
          throw new Error(
            msg('rotateLockFailed', { detail: result.stderr || result.stdout || result.code })
          )
        }
        if (
          session.abort.signal.aborted ||
          ctx.sessions.get(session.deviceId) !== session ||
          ctx.active?.deviceId !== session.deviceId ||
          ctx.active.viewToken !== request.viewToken ||
          session.generation !== request.generation
        ) {
          throw new Error(msg('inputStaleDuringRotation'))
        }
      }
    }
    if (request.input.kind === 'text') {
      if (request.input.ime) {
        // IME 组合文本：设备侧剪贴板 + 粘贴（ACK 只证明协议确认）
        await clipboardPaste(
          ctx,
          session,
          request.input.text,
          request.input.source,
          () =>
            ctx.sessions.get(session.deviceId) === session &&
            ctx.active?.deviceId === session.deviceId &&
            ctx.active.viewToken === request.viewToken &&
            session.runId === request.runId &&
            session.streamId === request.streamId &&
            session.generation === request.generation &&
            !session.rotating &&
            !session.abort.signal.aborted
        )
        return
      }
      for (const chunk of chunkUtf8(request.input.text)) {
        await writer.injectText(chunk)
      }
      return
    }
    if (request.input.kind === 'rotate') {
      // 在第一个 await 前封住新手势，成功、失败或会话取消都解除守卫。
      session.rotating = true
      try {
        await injectInput(request, context)
      } finally {
        session.rotating = false
      }
    } else {
      await injectInput(request, context)
    }
  })
}
