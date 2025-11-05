import { useState } from 'react'
import { Send, CornerDownLeft } from 'lucide-react'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'

interface MessageInputProps {
  onSend: (message: string) => void
  loading: boolean
  placeholder: string
}

export default function MessageInput({
  onSend,
  loading,
  placeholder,
}: MessageInputProps) {
  const [message, setMessage] = useState('')

  const handleSend = () => {
    if (message.trim() && !loading) {
      onSend(message)
      setMessage('')
    }
  }

  const handleKeyPress = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  return (
    <div className="relative">
      <textarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        onKeyDown={handleKeyPress}
        placeholder={placeholder}
        disabled={loading}
        rows={1}
        className="w-full pr-28 py-3 pl-4 resize-none outline-none transition-all duration-200"
        style={{
          background: 'rgba(255, 255, 255, 0.05)',
          border: '1px solid rgba(255, 255, 255, 0.15)',
          color: '#E0E0E0',
          fontFamily: 'Inter, Noto Sans, sans-serif',
          fontSize: '14px',
          borderRadius: '8px',
          lineHeight: '1.5'
        }}
        onFocus={(e) => e.target.style.borderColor = 'rgba(61, 220, 151, 0.5)'}
        onBlur={(e) => e.target.style.borderColor = 'rgba(255, 255, 255, 0.15)'}
      />
      <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
        <p className="text-xs flex items-center" style={{ color: 'rgba(224, 224, 224, 0.4)' }}>
          <CornerDownLeft className="w-3 h-3 mr-1" /> 发送
        </p>
        <button 
          onClick={handleSend} 
          disabled={loading || !message.trim()}
          className="p-2 rounded-lg transition-all duration-200 disabled:opacity-30"
          style={{
            background: (loading || !message.trim()) ? 'rgba(192, 196, 204, 0.2)' : 'linear-gradient(135deg, #3DDC97 0%, #4B9EFF 100%)',
            border: 'none'
          }}
          onMouseEnter={(e) => !loading && message.trim() && (e.currentTarget.style.transform = 'scale(1.05)')}
          onMouseLeave={(e) => !loading && (e.currentTarget.style.transform = 'scale(1)')}
        >
          <Send className="w-5 h-5 text-white" />
        </button>
      </div>
    </div>
  )
}