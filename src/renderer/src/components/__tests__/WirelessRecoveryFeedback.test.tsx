import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { WIRELESS_RECOVERY_COPY } from '@shared/wirelessRecovery'
import WirelessRecoveryFeedback from '../WirelessRecoveryFeedback'
import { useExternalStore } from '../../stores/externalStore'
const repair = vi.fn(),
  copy = vi.fn()
const messages = WIRELESS_RECOVERY_COPY['zh-CN']
beforeEach(() => {
  useExternalStore.setState({ recovery: { phase: 'idle', blocked: [] } })
  Object.assign(window, {
    api: {
      devices: {
        onWirelessRecoveryChanged: () => () => {},
        getWirelessRecoveryState: async () => ({ phase: 'idle', blocked: [] }),
        repairWirelessConnection: repair,
        copyWirelessDiagnostics: copy
      }
    }
  })
  repair.mockReset()
  copy.mockReset()
})
afterEach(cleanup)
const outcome = {
  ok: false as const,
  reason: 'unreachable' as const,
  host: '192.168.31.162',
  attemptId: 'attempt',
  repairable: true
}
it.each([false, true])(
  'explains all actions and repairs the owned attempt (device header: %s)',
  async (inDeviceHeader) => {
    repair.mockResolvedValue({ ok: true, serial: '192.168.31.162:5555' })
    const done = vi.fn()
    render(
      <WirelessRecoveryFeedback
        outcome={outcome}
        onRetry={vi.fn()}
        onRecovered={done}
        inDeviceHeader={inDeviceHeader}
      />
    )
    for (const [name, detail] of [
      [messages.retry, messages.retryTooltip],
      [messages.repair, messages.repairTooltip],
      [messages.copy, messages.copyTooltip]
    ]) {
      const button = screen.getByRole('button', { name })
      if (inDeviceHeader) fireEvent.mouseEnter(button)
      else fireEvent.focus(button)
      const tooltip = await screen.findByRole('tooltip')
      expect(tooltip.textContent).toContain(detail)
      expect(button.getAttribute('aria-describedby')).toBe(tooltip.id)
      if (inDeviceHeader) fireEvent.mouseLeave(button)
      else fireEvent.blur(button)
      expect(screen.queryByRole('tooltip')).toBeNull()
    }
    fireEvent.click(screen.getByRole('button', { name: messages.repair }))
    await waitFor(() => expect(done).toHaveBeenCalledWith('192.168.31.162:5555'))
    expect(repair).toHaveBeenCalledWith('attempt')
  }
)
it('reflects main task blockers and copies diagnostics through a dedicated API', async () => {
  const devices = window.api.devices
  vi.spyOn(devices, 'getWirelessRecoveryState').mockResolvedValue({
    phase: 'idle',
    blocked: ['安装 APK']
  })
  copy.mockResolvedValue(undefined)
  render(<WirelessRecoveryFeedback outcome={outcome} onRetry={vi.fn()} onRecovered={vi.fn()} />)
  await waitFor(() =>
    expect(screen.getByRole('button', { name: messages.repair })).toHaveProperty('disabled', true)
  )
  fireEvent.click(screen.getByRole('button', { name: messages.copy }))
  await screen.findByText('诊断已复制')
  expect(copy).toHaveBeenCalledWith('attempt')
  expect(repair).not.toHaveBeenCalled()
})
it('shows cancellation without claiming a recovered connection', async () => {
  repair.mockResolvedValue({ ok: false, cancelled: true, message: '' })
  const done = vi.fn()
  render(<WirelessRecoveryFeedback outcome={outcome} onRetry={vi.fn()} onRecovered={done} />)
  fireEvent.click(screen.getByRole('button', { name: messages.repair }))
  await waitFor(() =>
    expect(screen.getByRole('button', { name: messages.repair })).toHaveProperty('disabled', false)
  )
  expect(done).not.toHaveBeenCalled()
})
