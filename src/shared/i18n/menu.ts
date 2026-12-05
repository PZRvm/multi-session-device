import type { SettingsLocale } from './locale'

// 应用菜单域三语字典：Electron 默认菜单里每个 role 项的 label（src/main/menu/template.ts 取词）。
// Electron 的默认标签是源码写死的英文，不随系统语言也不随界面语言，所以逐项自带 label。
// zh-CN 为键集基准；zh-TW / en-US 用类型锁同型。{name} 由界面里的应用名（MAIN_COPY.appName）插值。
// 简体、繁体用词取 macOS 系统菜单的用词（AppKit MenuCommands.loctable 等系统字符串表）；
// 应用里已有叫法的动作沿用应用的叫法（复制、撤销，与截图编辑器、复制序列号一致）。
// en-US 与 Electron 默认标签逐字相同。

const zhCN = {
  // ---- 应用菜单（仅 macOS）----
  about: '关于{name}',
  services: '服务',
  hide: '隐藏{name}',
  hideOthers: '隐藏其他',
  showAll: '全部显示',
  quit: '退出{name}',
  // ---- File ----
  file: '文件',
  /** macOS 的 File 里是「关闭窗口」 */
  closeWindow: '关闭窗口',
  /** win32 的 File 里是 Exit；Window 末项是关闭 */
  exit: '退出',
  /** linux 的 File 里是 Quit */
  quitSimple: '退出',
  close: '关闭',
  // ---- Edit ----
  edit: '编辑',
  undo: '撤销',
  redo: '重做',
  cut: '剪切',
  copy: '复制',
  paste: '粘贴',
  delete: '删除',
  selectAll: '全选',
  /** 以下九项仅 macOS */
  pasteAndMatchStyle: '粘贴并匹配样式',
  substitutions: '替换',
  showSubstitutions: '显示替换',
  smartQuotes: '智能引号',
  smartDashes: '智能破折号',
  textReplacement: '文本替换',
  speech: '朗读',
  startSpeaking: '开始朗读',
  stopSpeaking: '停止朗读',
  // ---- View ----
  view: '显示',
  reload: '重新加载',
  forceReload: '强制重新加载',
  toggleDevTools: '切换开发者工具',
  actualSize: '实际大小',
  zoomIn: '放大',
  zoomOut: '缩小',
  toggleFullScreen: '进入全屏幕',
  // ---- Window ----
  window: '窗口',
  minimize: '最小化',
  zoom: '缩放',
  /** 仅 macOS */
  bringAllToFront: '前置全部窗口',
  help: '帮助'
}

export type MenuCopy = Record<keyof typeof zhCN, string>

const zhTW: MenuCopy = {
  about: '關於{name}',
  services: '服務',
  hide: '隱藏{name}',
  hideOthers: '隱藏其他',
  showAll: '顯示全部',
  quit: '結束{name}',
  file: '檔案',
  closeWindow: '關閉視窗',
  exit: '結束',
  quitSimple: '結束',
  close: '關閉',
  edit: '編輯',
  undo: '撤銷',
  redo: '重做',
  cut: '剪下',
  copy: '複製',
  paste: '貼上',
  delete: '刪除',
  selectAll: '全選',
  pasteAndMatchStyle: '貼上並符合樣式',
  substitutions: '替代',
  showSubstitutions: '顯示替代視窗',
  smartQuotes: '智慧引號',
  smartDashes: '智慧破折號',
  textReplacement: '文字替代',
  speech: '朗讀',
  startSpeaking: '開始朗讀',
  stopSpeaking: '停止朗讀',
  view: '顯示方式',
  reload: '重新載入',
  forceReload: '強制重新載入',
  toggleDevTools: '切換開發者工具',
  actualSize: '實際大小',
  zoomIn: '放大',
  zoomOut: '縮小',
  toggleFullScreen: '進入全螢幕',
  window: '視窗',
  minimize: '縮到最小',
  zoom: '縮放',
  bringAllToFront: '將此程式所有視窗移至最前',
  help: '輔助說明'
}

const enUS: MenuCopy = {
  about: 'About {name}',
  services: 'Services',
  hide: 'Hide {name}',
  hideOthers: 'Hide Others',
  showAll: 'Show All',
  quit: 'Quit {name}',
  file: 'File',
  closeWindow: 'Close Window',
  exit: 'Exit',
  quitSimple: 'Quit',
  close: 'Close',
  edit: 'Edit',
  undo: 'Undo',
  redo: 'Redo',
  cut: 'Cut',
  copy: 'Copy',
  paste: 'Paste',
  delete: 'Delete',
  selectAll: 'Select All',
  pasteAndMatchStyle: 'Paste and Match Style',
  substitutions: 'Substitutions',
  showSubstitutions: 'Show Substitutions',
  smartQuotes: 'Smart Quotes',
  smartDashes: 'Smart Dashes',
  textReplacement: 'Text Replacement',
  speech: 'Speech',
  startSpeaking: 'Start Speaking',
  stopSpeaking: 'Stop Speaking',
  view: 'View',
  reload: 'Reload',
  forceReload: 'Force Reload',
  toggleDevTools: 'Toggle Developer Tools',
  actualSize: 'Actual Size',
  zoomIn: 'Zoom In',
  zoomOut: 'Zoom Out',
  toggleFullScreen: 'Toggle Full Screen',
  window: 'Window',
  minimize: 'Minimize',
  zoom: 'Zoom',
  bringAllToFront: 'Bring All to Front',
  help: 'Help'
}

export const MENU_COPY: Record<SettingsLocale, MenuCopy> = {
  'zh-CN': zhCN,
  'zh-TW': zhTW,
  'en-US': enUS
}
