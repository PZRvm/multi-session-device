import { Menu, app } from 'electron'
import { onLocaleChange } from '../locale'
import { getLocaleState } from '../locale/store'
import { updatePolicy } from '../updatePolicy'
import { buildMenuTemplate, type MenuActions } from './template'

/** 安装应用菜单并跟随界面语言：按内存态立即装一次，之后每次 locale:set 重建——只换文案，
 *  结构、快捷键与动作不变。在三份恢复完成之后、建窗之前调用（Windows 的窗口菜单取自应用菜单）。
 *  启动到语言恢复完成之间仍是 Electron 默认菜单。返回解绑函数 */
export function installApplicationMenu(actions: MenuActions): () => void {
  const environment = {
    platform: process.platform,
    arch: process.arch,
    packaged: app.isPackaged,
    updateEntries: updatePolicy.showHeaderEntry || updatePolicy.showSettingsEntry
  }
  const apply = (): void => {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate(
        buildMenuTemplate({ ...environment, locale: getLocaleState(), actions })
      )
    )
  }
  apply()
  return onLocaleChange(apply)
}
