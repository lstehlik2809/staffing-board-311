import React from 'react';
import { IconPen } from '../lib/ui.jsx';

/** Who wrote a sentence, printed under every statement. `provenance`: 'llm' | 'template' | 'custom'. */
export default function Byline({ narrative, provenance }) {
  const text = provenance === 'custom' ? 'Rule-based sentence from the figures shown'
    : provenance === 'template' || narrative.source !== 'llm' ? 'Rule-based sentence (no language model)'
      : 'Machine-written, checked by code';
  return <p className="byline" title={narrative.reason || undefined}><IconPen />{text}</p>;
}
