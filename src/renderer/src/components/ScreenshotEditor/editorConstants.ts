// 截图编辑器常量与数据模型单源（迁入自 multi-session-browser @ 1c5db74，
// 本仓库 plan book/plans/2026-11-02-screenshot-editor.md）：档位（粗细/字号/马赛克
// 块径）、微信系六色色板、文本字体栈，以及六工具枚举、标注数据模型与裁剪视口平移
// 纯函数。
//
// 坐标体系（与契约 CaptureEditImagePayload 头注同源）：**全部标注与几何量一律存
// 原图像像素坐标**（图像空间），显示层由 Stage 统一乘显示缩放系数 scale（开窗
// 适配比例 × 滚轮缩放倍率，见 ZOOM_*），指针坐标 ÷scale 入图像坐标；导出按视口
// 整数尺寸出图、还原原始像素（见 AnnotationStage exportPng）——显示缩放只作用
// 显示层，不缩放标注语义。裁剪确认 = 视口原点平移纯函数 applyCropFrame：底图
// crop 改为选区、既有标注坐标平移 −选区原点保留。
//
// 坑点注记：马赛克块径为 Pixelate 滤镜 pixelSize（图像像素空间），马赛克节点必须
// cache({ pixelRatio: 1 })（konva issue #1591 维护者官方修复：规避 DPR 缩放屏上
// 块径漂移/右下暗边），见 AnnotationStage.tsx MosaicNode；文本工具用 Stage 容器上
// 叠 DOM textarea 承接 IME（Konva 官方可编辑文本模式）。

/** 工具枚举（位次拟微信序；扩展新工具在此扩联合；brush 为画笔） */
export type EditorToolId = 'rectangle' | 'ellipse' | 'arrow' | 'brush' | 'mosaic' | 'text' | 'crop'

/** 描边粗细三档（矩形/椭圆/箭头共用；图像像素空间，导出原样落成品不随显示缩放） */
export const STROKE_TIERS = [2, 5, 10] as const

/** 马赛克块径三档（Pixelate pixelSize；图像像素空间）——与粗细档共用同一选择器，
 *  工具激活时语义切换；视觉轮校准：细档 8 遮挡不充分升为 10，间距拉大档间区分 */
export const MOSAIC_PIXEL_TIERS = [10, 18, 28] as const

/** 文本字号三档（图像像素空间；用户裁决 32/42/54——实测更小值过小，工具条档名
 *  显示「小/中/大」不显数字） */
export const FONT_SIZE_TIERS = [32, 42, 54] as const

/** 标注六色色板（首色默认红；视觉轮校准定稿：以微信系色值为基，黄降一档明度保
 *  浅底可读、黑提亮保深底可读——渲染台三底实测定值） */
export const COLOR_PALETTE = [
  '#fa5151',
  '#e6a700',
  '#07c160',
  '#10aeff',
  '#ffffff',
  '#3d3d3d'
] as const

/** 色板色值类型（受控色态与色板标签映射的键） */
export type AnnotationColor = (typeof COLOR_PALETTE)[number]

/** 文本字体栈（对齐微信观感） */
export const ANNOTATION_FONT_STACK = '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'

/** 箭头实心头比例（pointerLength/pointerWidth 随粗细档成比例；头 fill 同 stroke 色；
 *  视觉轮校准：6/4.5 在粗档（10px）头面夸张失衡，降为 4/3） */
export const ARROW_POINTER_LENGTH_RATIO = 4
export const ARROW_POINTER_WIDTH_RATIO = 3

/** 马赛克画笔涂抹带宽度 = 块径 × 此系数（带面显著宽于块径才有打码观感） */
export const MOSAIC_BRUSH_WIDTH_RATIO = 2

/** 画笔路径采样步长（显示像素）：拖拽中每隔此距离才落一个折线点，抽稀防海量
 *  微段（图像坐标 = 此值 ÷ scale） */
export const BRUSH_SAMPLE_DISPLAY_PX = 2

/** 撤销栈上限（快照为浅拷贝数组，超限丢最旧——防长编辑无界膨胀） */
export const HISTORY_LIMIT = 50

/** 滚轮缩放倍率的下限与上限（相对开窗显示比例；交互迁自 multi-session-browser
 *  截图插件版编辑器的 wheelZoom） */
export const ZOOM_MIN = 0.25
export const ZOOM_MAX = 4

/** 滚轮一格的缩放系数：上滚放大、下滚缩小 */
export const ZOOM_IN_FACTOR = 1.1
export const ZOOM_OUT_FACTOR = 0.9

/** 滚轮一步后的缩放倍率（纯函数）：deltaY < 0 放大、> 0 缩小，夹在 [ZOOM_MIN,
 *  ZOOM_MAX]；deltaY 为 0（横向滚动）原样返回 */
export function nextZoom(current: number, deltaY: number): number {
  if (deltaY === 0) return current
  const factor = deltaY < 0 ? ZOOM_IN_FACTOR : ZOOM_OUT_FACTOR
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, current * factor))
}

// ===== 标注数据模型（当前视口图像坐标；见模块头注坐标体系） =====

export interface RectAnnotation {
  id: string
  kind: 'rect'
  /** 左上角 */
  x: number
  y: number
  width: number
  height: number
  stroke: string
  strokeWidth: number
}

export interface EllipseAnnotation {
  id: string
  kind: 'ellipse'
  /** 圆心 */
  x: number
  y: number
  radiusX: number
  radiusY: number
  stroke: string
  strokeWidth: number
}

export interface ArrowAnnotation {
  id: string
  kind: 'arrow'
  /** 起点与终点（拖拽方向决定指向） */
  x1: number
  y1: number
  x2: number
  y2: number
  stroke: string
  strokeWidth: number
}

export interface MosaicAnnotation {
  id: string
  kind: 'mosaic'
  x: number
  y: number
  width: number
  height: number
  /** 块径（Pixelate pixelSize，图像像素空间） */
  pixelSize: number
}

/** 画笔标注：points 为扁平折线 [x1,y1,x2,y2,...]（图像坐标，绝对坐标非平移量——
 *  拖动提交按位移增量整体平移，同箭头语义） */
export interface BrushAnnotation {
  id: string
  kind: 'brush'
  points: number[]
  stroke: string
  strokeWidth: number
}

/** 马赛克画笔标注：涂抹路径像素化。points 同画笔扁平折线；pixelSize 为块径（图像
 *  像素），width 为涂抹带宽度（= 块径 × 2——带面显著宽于块径才有打码观感，比例注
 *  记于设计段）。渲染 = 路径包围盒内的像素化底图按涂抹路径形状遮蔽（offscreen
 *  canvas 合成单节点，见 AnnotationStage buildMosaicBrushCanvas——降采样/升采样像
 *  素化，手写兜底技法，不经 Konva 滤镜/cache） */
export interface MosaicBrushAnnotation {
  id: string
  kind: 'mosaicBrush'
  points: number[]
  pixelSize: number
  width: number
}

export interface TextAnnotation {
  id: string
  kind: 'text'
  /** 文本块左上角 */
  x: number
  y: number
  text: string
  fontSize: number
  fill: string
}

export type Annotation =
  | RectAnnotation
  | EllipseAnnotation
  | ArrowAnnotation
  | BrushAnnotation
  | MosaicAnnotation
  | MosaicBrushAnnotation
  | TextAnnotation

/** 当前视口（裁剪框架）：origin 为底图内偏移（未裁剪时 0,0），width/height 为视口
 *  图像尺寸——底图节点 crop 与 Stage 度量都由它派生；标注坐标均为「视口内图像坐标」
 *  （裁剪确认时随 applyCropFrame 平移改写） */
export interface EditorView {
  originX: number
  originY: number
  width: number
  height: number
}

/** 撤销快照（标注数组 + 视口整体入栈：裁剪确认/标注增改均产生新快照） */
export interface EditorSnapshot {
  annotations: Annotation[]
  view: EditorView
}

/** 两点归一化为正矩形（拖拽可向任意方向） */
export function normRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { x: number; y: number; width: number; height: number } {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1)
  }
}

/** 裁剪确认纯函数（风险控制：标注统一存图像坐标 + 原点平移纯函数）：视口收为选区
 *  （origin 随选区平移、宽高改选区宽高），既有标注坐标平移 −选区原点保留——标注
 *  落在选区外的部分由 Stage 画布边界自然裁掉（导出取视口，同样不含）。选区先与
 *  当前视口求交并夹出至少 1px（undo 改回视口后旧选区可能越界的防御性归位） */
export function applyCropFrame(
  view: EditorView,
  selection: { x: number; y: number; width: number; height: number },
  annotations: Annotation[]
): EditorSnapshot {
  const x = Math.max(0, Math.min(selection.x, Math.max(0, view.width - 1)))
  const y = Math.max(0, Math.min(selection.y, Math.max(0, view.height - 1)))
  const width = Math.max(1, Math.min(selection.width, view.width - x))
  const height = Math.max(1, Math.min(selection.height, view.height - y))
  const nextView: EditorView = {
    originX: view.originX + x,
    originY: view.originY + y,
    width,
    height
  }
  const dx = x
  const dy = y
  const shifted = annotations.map((annotation): Annotation | null => {
    switch (annotation.kind) {
      case 'rect':
      case 'text':
      case 'ellipse':
        return { ...annotation, x: annotation.x - dx, y: annotation.y - dy }
      case 'mosaic': {
        // 保留原位置的交集，不能把裁掉的马赛克搬入保留区域。
        const left = Math.max(annotation.x, x)
        const top = Math.max(annotation.y, y)
        const right = Math.min(annotation.x + annotation.width, x + width)
        const bottom = Math.min(annotation.y + annotation.height, y + height)
        if (right <= left || bottom <= top) return null
        return {
          ...annotation,
          width: right - left,
          height: bottom - top,
          x: left - dx,
          y: top - dy
        }
      }
      case 'arrow':
        return {
          ...annotation,
          x1: annotation.x1 - dx,
          y1: annotation.y1 - dy,
          x2: annotation.x2 - dx,
          y2: annotation.y2 - dy
        }
      case 'brush':
      case 'mosaicBrush':
        // 折线整体平移（绝对坐标逐点 −选区原点）；越出选区的点由画布边界自然
        // 裁掉（导出取视口，同箭头语义）
        return {
          ...annotation,
          points: annotation.points.map((v, i) => v - (i % 2 === 0 ? dx : dy))
        }
    }
  })
  return { view: nextView, annotations: shifted.filter((a): a is Annotation => a !== null) }
}

// ===== 标注 id（模块级自增计数即可——窗内自持、关窗即弃，无需全局唯一） =====
let annotationSeq = 0

export function nextAnnotationId(): string {
  annotationSeq += 1
  return `ann-${annotationSeq}`
}
