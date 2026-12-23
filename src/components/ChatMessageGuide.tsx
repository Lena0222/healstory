import React from 'react';

// ── Figma: Components › Chat message / Guide (154:32)
// No bg/border — plain text block, w=358, gap=8
// Heading: 18px 500 lh26 on-surface
// Body: 16px 400 lh24 on-surface

export type ChatMessageGuideProps = React.HTMLAttributes<HTMLDivElement> & {
  heading?: string;
  message?: string;
};

export function ChatMessageGuide({heading='기억나는 것만 알려주세요', message='모두 답하지 않아도 지금 내용만 기록할 수 있어요.', style, ...props}: ChatMessageGuideProps) {
  return (
    <div
      {...props}
      style={{
        display:'flex',
        flexDirection:'column',
        gap:'var(--spacing-sm)',
        width:'100%',
        maxWidth:'100%',
        color:'var(--color-on-surface)',
        ...style,
      }}
    >
      <p style={{margin:0,fontSize:18,lineHeight:'26px',fontWeight:500,wordBreak:'break-word'}}>
        {heading}
      </p>
      <p style={{margin:0,fontSize:16,lineHeight:'24px',fontWeight:400,wordBreak:'break-word'}}>
        {message}
      </p>
    </div>
  );
}
ChatMessageGuide.displayName = 'Chat Message / Guide';
export default ChatMessageGuide;
