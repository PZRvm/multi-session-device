import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SETTINGS_COPY } from '@shared/i18n'
import AppearanceModePicker from '../AppearanceModePicker'

/**
 * 外观三态选择（审计 2026-12-07 测试缺口补齐——42d1890 修复批前无专属测试）：
 * 分段直选与紧凑下拉两形态、选中态、键盘漫游与焦点归还。
 */

const copy = SETTINGS_COPY['zh-CN']

afterEach(cleanup)

describe('分段形态（宽态直选）', () => {
  it('group 标签与三段按钮；当前态 aria-pressed；点击回调对应模式', () => {
    const onChange = vi.fn()
    const { rerender } = render(<AppearanceModePicker mode="system" onChange={onChange} />)
    const group = screen.getByRole('group', { name: copy.appearance })
    expect(group).toBeTruthy()
    for (const key of ['system', 'light', 'dark'] as const) {
      const button = screen.getByRole('button', { name: copy[key] })
      expect(button.getAttribute('aria-pressed')).toBe(key === 'system' ? 'true' : 'false')
      fireEvent.click(button)
      expect(onChange).toHaveBeenLastCalledWith(key)
    }
    rerender(<AppearanceModePicker mode="dark" onChange={onChange} />)
    expect(screen.getByRole('button', { name: copy.dark }).getAttribute('aria-pressed')).toBe(
      'true'
    )
    expect(screen.getByRole('button', { name: copy.light }).getAttribute('aria-pressed')).toBe(
      'false'
    )
  })
})

describe('紧凑形态（窄态单图标 + 下拉）', () => {
  const setup = (): { onChange: ReturnType<typeof vi.fn> } => {
    const onChange = vi.fn()
    render(
      <AppearanceModePicker mode="system" onChange={onChange} compact triggerLabel="亮暗模式" />
    )
    return { onChange }
  }

  it('触发钮可访问名与展开态；菜单三态选中高亮；点选回调并关闭', () => {
    const { onChange } = setup()
    const trigger = screen.getByRole('button', { name: '亮暗模式' })
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    const menu = screen.getByRole('menu', { name: '亮暗模式' })
    expect(menu).toBeTruthy()
    for (const key of ['system', 'light', 'dark'] as const) {
      const item = screen.getByRole('menuitemradio', { name: copy[key] })
      expect(item.getAttribute('aria-checked')).toBe(key === 'system' ? 'true' : 'false')
    }
    fireEvent.click(screen.getByRole('menuitemradio', { name: copy.dark }))
    expect(onChange).toHaveBeenCalledWith('dark')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
  })

  it('再次点击触发钮收起；触发钮 ArrowDown 直接展开', () => {
    setup()
    const trigger = screen.getByRole('button', { name: '亮暗模式' })
    fireEvent.click(trigger)
    expect(screen.queryByRole('menu')).not.toBeNull()
    fireEvent.click(trigger)
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    expect(screen.queryByRole('menu')).not.toBeNull()
  })

  it('打开时焦点落到当前选中项；菜单内键盘漫游；Esc 关闭并归还焦点', () => {
    setup()
    const trigger = screen.getByRole('button', { name: '亮暗模式' })
    fireEvent.click(trigger)
    // 打开时焦点自动落到 aria-checked=true 的项
    expect((document.activeElement as HTMLElement).getAttribute('aria-checked')).toBe('true')
    // 漫游键在菜单项上派发：ArrowDown 到下一项、Home/End 两端、ArrowUp 回环
    const item = (name: string): HTMLElement => screen.getByRole('menuitemradio', { name })
    fireEvent.keyDown(item(copy.system), { key: 'ArrowDown' })
    expect(document.activeElement).toBe(item(copy.light))
    fireEvent.keyDown(item(copy.light), { key: 'Home' })
    expect(document.activeElement).toBe(item(copy.system))
    fireEvent.keyDown(item(copy.system), { key: 'End' })
    expect(document.activeElement).toBe(item(copy.dark))
    fireEvent.keyDown(item(copy.dark), { key: 'ArrowUp' })
    expect(document.activeElement).toBe(item(copy.light))
    // Esc 关闭并归还焦点
    fireEvent.keyDown(item(copy.light), { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })
})
