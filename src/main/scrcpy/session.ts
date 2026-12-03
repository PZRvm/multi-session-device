import { adbRecovery } from '../emulator/adbRecovery'
import { randomUUID } from 'node:crypto'
import type { ScrcpyMediaStreamPacket } from '@yume-chan/scrcpy'
import { msg } from '../locale'
import { GopCache } from './cache'
import { refreshClipboardBinding } from './clipboardBridge'
import { startControlReader, wrapWriter } from './controlChannel'
import { destroySession } from './lifecycle'
import { handleMediaPacket, sendResync } from './media'
import { connectTcp, runAdb, spawnProc } from './proc'
import { establishTransport } from './transport'
import type { Transport } from './transport'
import {
  ACK_STALL_MS,
  ESTABLISH_ATTEMPTS,
  ESTABLISH_RETRY_DELAY_MS,
  type ManagerContext,
  type ScreenSessionTarget,
  type StreamSession
} from './types'

export const runSession = async (ctx: ManagerContext, session: StreamSession): Promise<void> => {
  const abort = session.abort
  try {
    // 无线闪断后重建会话时 adbd 可能仍在恢复窗口——建立首次失败自动再试一次，吸收
    // 瞬时竞态（2026-11-10 调查：冷启动 1-2s 靠 1s 轮重试收敛，偶发超限失败即用户
    // 可见的「画面连接失败」）。仅限 transport 从未建立；流阶段错误仍由 renderer 重试点驱动。
    let transport: Transport | null = null
    for (let attempt = 1; attempt <= ESTABLISH_ATTEMPTS; attempt += 1) {
      try {
        transport = await (ctx.deps.establish ?? establishTransport)({
          serial: session.serial,
          adbPath: ctx.deps.adbPath(),
          serverPath: ctx.serverPathFor(),
          run: (path, args, timeoutMs) => runAdb(path, args, timeoutMs),
          spawn: (path, args, env) => spawnProc(path, args, env),
          connect: (port) => connectTcp(port),
          toolEnv: ctx.deps.toolEnv,
          signal: abort.signal
        })
        break
      } catch (error) {
        if (attempt >= ESTABLISH_ATTEMPTS || abort.signal.aborted) throw error
        await new Promise((resolve) => setTimeout(resolve, ESTABLISH_RETRY_DELAY_MS))
        if (abort.signal.aborted) throw error
      }
    }
    if (!transport) throw new Error('establish unreachable')
    if (abort.signal.aborted) {
      await transport.teardown()
      return
    }
    session.transport = transport
    session.writer = wrapWriter(transport)
    startControlReader(ctx, session)
    if (
      transport.videoSize.width <= 0 ||
      transport.videoSize.width > 65_535 ||
      transport.videoSize.height <= 0 ||
      transport.videoSize.height > 65_535
    ) {
      throw new Error(
        msg('videoSizeInvalid', {
          width: transport.videoSize.width,
          height: transport.videoSize.height
        })
      )
    }
    session.format = {
      codec: 'h264',
      width: transport.videoSize.width,
      height: transport.videoSize.height
    }
    session.state = 'ready'
    refreshClipboardBinding(ctx)
    ctx.sendState(session)

    const reader = transport.mediaStream.getReader()
    let stallCheckAt = Date.now()
    for (;;) {
      if (abort.signal.aborted) break
      const { done, value } = await reader.read()
      if (done) break
      handleMediaPacket(ctx, session, value as ScrcpyMediaStreamPacket)

      // ACK 停滞检测：renderer 掉队就作废依赖段重新突发，不无限发送
      const now = Date.now()
      if (now - stallCheckAt > ACK_STALL_MS) {
        stallCheckAt = now
        if (
          session.resyncArmed &&
          session.outbox.length > 0 &&
          now - session.outbox[0].sentAt > ACK_STALL_MS &&
          ctx.active?.deviceId === session.deviceId
        ) {
          session.waitingResync = true
          sendResync(ctx, session)
        }
      }
    }
    session.state = 'closed'
    if (session.protectedContent) ctx.sendState(session)
  } catch (error) {
    if (abort.signal.aborted) return
    session.state = 'error'
    session.error = error instanceof Error ? error.message : String(error)
    ctx.sendState(session)
  } finally {
    if (ctx.sessions.get(session.deviceId) === session) await destroySession(ctx, session.deviceId)
  }
}

export const ensureSession = async (
  ctx: ManagerContext,
  device: ScreenSessionTarget
): Promise<void> => {
  adbRecovery.assertOpen()
  const existing = ctx.sessions.get(device.id)
  if (existing) {
    if (existing.runId === device.runId) return // 同代次幂等（并发 ensureSession 共享结果）
    await destroySession(ctx, device.id)
  }
  const session: StreamSession = {
    deviceId: device.id,
    runId: device.runId,
    serial: device.serial,
    external: device.external === true,
    protectedContent: false,
    streamId: randomUUID(),
    generation: 0,
    seq: 0,
    ptsBase: null,
    format: { codec: 'h264', width: 0, height: 0 },
    state: 'connecting',
    cache: new GopCache(),
    transport: null,
    writer: null,
    abort: new AbortController(),
    outbox: [],
    waitingResync: false,
    resyncArmed: true,
    nullReplayStalls: 0,
    resetAttempts: 0,
    recoveryProgress: null,
    recovery: null,
    pressedPointers: new Set(),
    pressedKeys: new Set(),
    rotating: false,
    clipboardSequence: 0,
    clipboardQueue: null,
    cleanup: null
  }
  ctx.sessions.set(device.id, session)
  ctx.sendState(session)
  void runSession(ctx, session)
}
