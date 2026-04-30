import { siAnthropic, siGoogle, siMeta, siDeepseek, siMistralai, siBytedance } from 'simple-icons'

interface Props {
  provider: string
  size?: number
  className?: string
}

// Brand configs for providers with custom designs
const BRAND: Record<string, { bg: string; fg: string; label: string }> = {
  'OpenAI':   { bg: '#000000', fg: '#ffffff', label: 'OAI' },
  'Cohere':   { bg: '#39594D', fg: '#ffffff', label: 'Co'  },
  '阿里云':   { bg: '#FF6A00', fg: '#ffffff', label: '阿'  },
  '智谱 AI':  { bg: '#3470FF', fg: '#ffffff', label: '智'  },
  '月之暗面': { bg: '#0F0F1A', fg: '#a78bfa', label: '月'  },
  '其他':     { bg: '#6B7280', fg: '#ffffff', label: 'AI'  },
}

// simple-icons entries for supported providers
const SI_ICONS: Record<string, { path: string; hex: string }> = {
  'Anthropic':  siAnthropic,
  'Google':     siGoogle,
  'Meta':       siMeta,
  'DeepSeek':   siDeepseek,
  'Mistral':    siMistralai,
  '字节跳动':   siBytedance,
}

// OpenAI custom SVG (their knot logo, simplified)
function OpenAILogo({ size }: { size: number }) {
  const r = Math.round(size * 0.22)
  return (
    <div style={{ width: size, height: size, background: '#000', borderRadius: r, flexShrink: 0 }}
      className="flex items-center justify-center">
      <svg width={size * 0.65} height={size * 0.65} viewBox="0 0 24 24" fill="none">
        <path fill="#fff" d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.676l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667zm2.01-3.023l-.141-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.795.795 0 0 0-.393.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.597 1.5-2.607-1.5z"/>
      </svg>
    </div>
  )
}

// simple-icons based logo
function SiLogo({ icon, size }: { icon: { path: string; hex: string }; size: number }) {
  const r = Math.round(size * 0.22)
  const bg = `#${icon.hex}`
  // Use white or dark text based on luminance
  const hex = parseInt(icon.hex, 16)
  const r2 = (hex >> 16) & 255, g2 = (hex >> 8) & 255, b2 = hex & 255
  const lum = (0.299 * r2 + 0.587 * g2 + 0.114 * b2) / 255
  const fg = lum > 0.5 ? '#000000' : '#ffffff'

  return (
    <div style={{ width: size, height: size, background: bg, borderRadius: r, flexShrink: 0 }}
      className="flex items-center justify-center">
      <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill={fg}>
        <path d={icon.path} />
      </svg>
    </div>
  )
}

// Letter badge fallback
function LetterLogo({ bg, fg, label, size }: { bg: string; fg: string; label: string; size: number }) {
  const r = Math.round(size * 0.22)
  const fontSize = label.length > 2 ? size * 0.28 : size * 0.36
  return (
    <div style={{ width: size, height: size, background: bg, borderRadius: r, flexShrink: 0, color: fg, fontSize }}
      className="flex items-center justify-center font-bold leading-none select-none">
      {label}
    </div>
  )
}

export function ProviderLogo({ provider, size = 28, className = '' }: Props) {
  const wrapClass = className ? ` ${className}` : ''

  if (provider === 'OpenAI') {
    return <span className={`inline-flex${wrapClass}`}><OpenAILogo size={size} /></span>
  }

  const si = SI_ICONS[provider]
  if (si) {
    return <span className={`inline-flex${wrapClass}`}><SiLogo icon={si} size={size} /></span>
  }

  const brand = BRAND[provider] || BRAND['其他']
  return (
    <span className={`inline-flex${wrapClass}`}>
      <LetterLogo bg={brand.bg} fg={brand.fg} label={brand.label} size={size} />
    </span>
  )
}
