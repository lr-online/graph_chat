// Markdown渲染组件
// 为节点内容提供简洁的markdown渲染

import React from 'react'

interface MarkdownRendererProps {
  content: string
  className?: string
  maxLines?: number
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  className = '',
  maxLines
}) => {
  // 简单的markdown解析
  const parseMarkdown = (text: string): Array<{ type: string; content: string; style?: React.CSSProperties }> => {
    const elements: Array<{ type: string; content: string; style?: React.CSSProperties }> = []
    const lines = text.split('\n')
    
    for (let i = 0; i < lines.length && (maxLines === undefined || i < maxLines); i++) {
      const line = lines[i].trim()
      
      if (!line) {
        elements.push({ type: 'br', content: '' })
        continue
      }
      
      // 处理标题 (# ## ###)
      if (line.startsWith('# ')) {
        elements.push({
          type: 'h1',
          content: line.substring(2),
          style: { fontSize: '1.1rem', fontWeight: '600', color: '#1f2937', marginBottom: '4px' }
        })
        continue
      }
      if (line.startsWith('## ')) {
        elements.push({
          type: 'h2',
          content: line.substring(3),
          style: { fontSize: '1rem', fontWeight: '600', color: '#374151', marginBottom: '4px' }
        })
        continue
      }
      if (line.startsWith('### ')) {
        elements.push({
          type: 'h3',
          content: line.substring(4),
          style: { fontSize: '0.95rem', fontWeight: '600', color: '#4b5563', marginBottom: '4px' }
        })
        continue
      }
      
      // 处理列表 (- * 1.)
      if (line.match(/^[-*]\s/)) {
        elements.push({
          type: 'li',
          content: line.substring(2),
          style: { paddingLeft: '1rem', marginBottom: '2px' }
        })
        continue
      }
      
      // 处理粗体 (**text**)
      if (line.includes('**')) {
        const parts = line.split('**')
        const processedLine = parts.map((part, index) => 
          index % 2 === 1 ? { type: 'strong', content: part } : { type: 'text', content: part }
        ).flat()
        
        elements.push({
          type: 'line',
          content: '',
          style: { lineHeight: '1.4' }
        })
        
        processedLine.forEach(part => {
          if (part.type === 'strong') {
            elements.push({
              type: 'strong',
              content: part.content,
              style: { fontWeight: '600' }
            })
          } else if (part.content) {
            elements.push({
              type: 'text',
              content: part.content,
              style: { color: '#374151' }
            })
          }
        })
        continue
      }
      
      // 处理代码块 (`code`)
      if (line.includes('`')) {
        const parts = line.split('`')
        const processedLine = parts.map((part, index) => 
          index % 2 === 1 ? { type: 'code', content: part } : { type: 'text', content: part }
        ).flat()
        
        elements.push({
          type: 'line',
          content: '',
          style: { lineHeight: '1.4' }
        })
        
        processedLine.forEach(part => {
          if (part.type === 'code') {
            elements.push({
              type: 'code',
              content: part.content,
              style: {
                backgroundColor: '#f3f4f6',
                padding: '1px 4px',
                borderRadius: '4px',
                fontSize: '0.85rem',
                fontFamily: 'monospace'
              }
            })
          } else if (part.content) {
            elements.push({
              type: 'text',
              content: part.content,
              style: { color: '#374151' }
            })
          }
        })
        continue
      }

      // 处理粗体 (**text**)
      if (line.includes('**')) {
        const parts = line.split(/(\*\*.*?\*\*)/g).filter(p => p.length > 0)
        const processedLine: Array<{ type: string; content: string }> = []

        parts.forEach(part => {
          if (part.startsWith('**') && part.endsWith('**')) {
            processedLine.push({ type: 'strong', content: part.slice(2, -2) })
          } else {
            processedLine.push({ type: 'text', content: part })
          }
        })

        elements.push({
          type: 'line',
          content: '',
          style: { lineHeight: '1.4' }
        })

        processedLine.forEach(part => {
          if (part.type === 'strong') {
            elements.push({
              type: 'strong',
              content: part.content,
              style: { fontWeight: '600' }
            })
          } else if (part.content) {
            elements.push({
              type: 'text',
              content: part.content,
              style: { color: '#374151' }
            })
          }
        })
        continue
      }

      // 普通文本
      elements.push({
        type: 'text',
        content: line,
        style: { color: '#374151', lineHeight: '1.4' }
      })
      
      // 如果不是最后一行，添加间距
      if (i < lines.length - 1 && (maxLines === undefined || i < maxLines - 1)) {
        elements.push({ type: 'br', content: '' })
      }
    }
    
    // 如果有省略的内容，添加提示
    if (maxLines !== undefined && lines.length > maxLines) {
      elements.push({
        type: 'text',
        content: '...',
        style: { color: '#9ca3af', fontStyle: 'italic' }
      })
    }
    
    return elements
  }

  const elements = parseMarkdown(content)

  return (
    <div className={`${className}`}>
      {elements.map((element, index) => {
        if (element.type === 'br') {
          return <br key={index} />
        }
        
        if (element.type === 'h1') {
          return (
            <h1 key={index} style={element.style}>
              {element.content}
            </h1>
          )
        }
        
        if (element.type === 'h2') {
          return (
            <h2 key={index} style={element.style}>
              {element.content}
            </h2>
          )
        }
        
        if (element.type === 'h3') {
          return (
            <h3 key={index} style={element.style}>
              {element.content}
            </h3>
          )
        }
        
        if (element.type === 'li') {
          return (
            <div key={index} style={element.style} className="flex">
              <span style={{ marginRight: '4px' }}>•</span>
              <span>{element.content}</span>
            </div>
          )
        }
        
        if (element.type === 'strong') {
          return (
            <strong key={index} style={element.style}>
              {element.content}
            </strong>
          )
        }
        
        if (element.type === 'code') {
          return (
            <code key={index} style={element.style}>
              {element.content}
            </code>
          )
        }
        
        if (element.type === 'text') {
          return (
            <span key={index} style={element.style}>
              {element.content}
            </span>
          )
        }
        
        return null
      })}
    </div>
  )
}