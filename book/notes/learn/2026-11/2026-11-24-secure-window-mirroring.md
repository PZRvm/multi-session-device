---
description: 真机密码页投屏黑屏可用当前显示的可见安全窗口标记定位，检测需考虑安卓版本和厂商输出格式
tags: [android, scrcpy, 黑屏, FLAG_SECURE, 密码]
---

# 密码页投屏黑屏先查可见安全窗口

荣耀 30 Pro（HarmonyOS 4.2，Android API 31）锁屏时，ADB 读取到 System UI 前台窗口带 `FLAG_SECURE`。同一设备普通页面采样没有命中。安全键盘可能是独立的输入法窗口，查 App 的前台窗口时也要查看主屏上可见的输入法窗口。

`dumpsys window` 分别列出各显示的焦点和窗口详情。按主屏显示 ID 关联焦点，检查窗口可见性和 `fl` 字段。厂商输出缺少相应字段时保留未知。Android 12 以前 scrcpy 的 SurfaceControl 路径可能拿到安全窗口，旧版本的标记和投屏遮挡不能直接对应。

[Android 安全窗口说明](https://developer.android.com/reference/android/view/WindowManager.LayoutParams#FLAG_SECURE) · [scrcpy 3.3.3 的采集实现](https://github.com/Genymobile/scrcpy/blob/v3.3.3/server/src/main/java/com/genymobile/scrcpy/video/ScreenCapture.java)
