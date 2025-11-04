// 注意力权重颜色映射工具
// 用于根据注意力权重生成相应的颜色方案

import { AttentionHeatmapConfig } from '../types'

// D3颜色方案
export const COLOR_SCHEMES = {
  viridis: ['#440154', '#482878', '#3e4989', '#31688e', '#26828e', '#1f9e89', '#35b779', '#6ece58', '#b5de2b', '#fde725'],
  plasma: ['#0d0887', '#46039f', '#7201a8', '#9c179e', '#bd3786', '#d8576b', '#ed7953', '#fb9f3a', '#fdca26', '#f0f921'],
  inferno: ['#000004', '#1b0c41', '#4a0c6b', '#781c6d', '#a52c60', '#cf4446', '#ed6925', '#fb9b06', '#f7d13d', '#fcffa4'],
  magma: ['#000004', '#1c0a3e', '#3b0f70', '#5c1a81', '#7e25a7', '#a0327b', '#bd4866', '#d65d61', '#ed7953', '#fb9b06']
} as const

/**
 * 线性插值两个颜色
 */
function interpolateColor(color1: string, color2: string, factor: number): string {
  const c1 = hexToRgb(color1)
  const c2 = hexToRgb(color2)
  
  if (!c1 || !c2) return color2
  
  const r = Math.round(c1.r + factor * (c2.r - c1.r))
  const g = Math.round(c1.g + factor * (c2.g - c1.g))
  const b = Math.round(c1.b + factor * (c2.b - c1.b))
  
  return rgbToHex(r, g, b)
}

/**
 * 将十六进制颜色转换为RGB
 */
function hexToRgb(hex: string): { r: number, g: number, b: number } | null {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  return result ? {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16)
  } : null
}

/**
 * 将RGB转换为十六进制颜色
 */
function rgbToHex(r: number, g: number, b: number): string {
  return "#" + [r, g, b].map(x => {
    const hex = x.toString(16)
    return hex.length === 1 ? "0" + hex : hex
  }).join("")
}

/**
 * 根据权重值获取颜色
 */
export function getAttentionColor(
  weight: number,
  minWeight: number,
  maxWeight: number,
  colorScheme: keyof typeof COLOR_SCHEMES = 'viridis',
  showLowAttention: boolean = true
): string {
  // 归一化权重值到0-1范围
  if (maxWeight <= minWeight) {
    return COLOR_SCHEMES[colorScheme][0] // 返回最低颜色
  }
  
  const normalizedWeight = Math.max(0, Math.min(1, (weight - minWeight) / (maxWeight - minWeight)))
  
  // 选择颜色方案
  const colors = COLOR_SCHEMES[colorScheme]
  
  if (normalizedWeight === 0) {
    return showLowAttention ? colors[0] : 'rgba(200, 200, 200, 0.3)' // 低权重时返回灰色
  }
  
  // 在颜色数组中插值
  const index = normalizedWeight * (colors.length - 1)
  const lowerIndex = Math.floor(index)
  const upperIndex = Math.ceil(index)
  const factor = index - lowerIndex
  
  if (upperIndex >= colors.length) {
    return colors[colors.length - 1]
  }
  
  if (factor === 0) {
    return colors[lowerIndex]
  }
  
  return interpolateColor(colors[lowerIndex], colors[upperIndex], factor)
}

/**
 * 获取节点的透明度
 */
export function getNodeOpacity(weight: number, minWeight: number, maxWeight: number): number {
  if (maxWeight <= minWeight) return 0.8
  
  const normalizedWeight = Math.max(0, Math.min(1, (weight - minWeight) / (maxWeight - minWeight)))
  
  // 低权重节点稍微透明，高权重节点完全不透明
  return 0.3 + (normalizedWeight * 0.7)
}

/**
 * 计算权重分位数（用于动态阈值）
 */
export function calculateWeightThresholds(weights: number[]): { min: number, q25: number, median: number, q75: number, max: number } {
  if (weights.length === 0) {
    return { min: 0, q25: 0, median: 0, q75: 0, max: 0 }
  }
  
  const sorted = [...weights].sort((a, b) => a - b)
  
  const quantile = (p: number) => {
    const index = p * (sorted.length - 1)
    const lower = Math.floor(index)
    const upper = Math.ceil(index)
    const weight = index - lower
    
    if (upper >= sorted.length) return sorted[lower]
    return sorted[lower] * (1 - weight) + sorted[upper] * weight
  }
  
  return {
    min: sorted[0],
    q25: quantile(0.25),
    median: quantile(0.5),
    q75: quantile(0.75),
    max: sorted[sorted.length - 1]
  }
}

/**
 * 生成注意力热力图颜色渐变
 */
export function generateAttentionGradient(
  config: AttentionHeatmapConfig,
  weights: number[]
): { color: string, opacity: number, weight: number }[] {
  const thresholds = calculateWeightThresholds(weights)
  
  // 使用动态阈值或配置的阈值
  const minWeight = config.minWeight || thresholds.q25
  const maxWeight = config.maxWeight || thresholds.max
  
  return weights.map(weight => ({
    weight,
    color: getAttentionColor(weight, minWeight, maxWeight, config.colorScale),
    opacity: getNodeOpacity(weight, minWeight, maxWeight)
  }))
}

/**
 * 预定义的热力图配置模板
 */
export const ATTENTION_HEATMAP_PRESETS = {
  subtle: {
    enabled: true,
    minWeight: 0.1,
    maxWeight: 5.0,
    colorScale: 'viridis' as const,
    showLabels: false
  },
  standard: {
    enabled: true,
    minWeight: 0.0,
    maxWeight: 3.0,
    colorScale: 'plasma' as const,
    showLabels: true
  },
  dramatic: {
    enabled: true,
    minWeight: 0.0,
    maxWeight: 8.0,
    colorScale: 'inferno' as const,
    showLabels: true
  },
  disabled: {
    enabled: false,
    minWeight: 0,
    maxWeight: 1,
    colorScale: 'viridis' as const,
    showLabels: false
  }
}