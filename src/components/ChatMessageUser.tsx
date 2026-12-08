import React from 'react';

// ── Figma: Components › Chat message / User (154:28)
// bg primary-soft (#eceef5), radius lg (16px) all corners, p=16, w=320
// Text: 16px 400 lh24 on-surface

export type ChatMessageUserProps = React.HTMLAttributes<HTMLDivElement> & {
  message?: string;
};

export function ChatMessageUser({message='오늘 예시 미소치과에서 얇은 철사로 바꿨어. 앞니가 시리고 5만 원 결제했어.', style, ...props}: ChatMessageUserProps) {
  return (
    <div
      {...props}
      style={{
        backgroundColor:'var(--color-primary-soft)',
        borderRadius:'var(--radius-lg)',
        padding:'var(--spacing-lg)',
        width:320,
        maxWidth:'100%',
        overflow:'hidden',
        ...style,
      }}
    >
      <p style={{
        margin:0,
        fontSize:16,
        lineHeight:'24px',
        fontWeight:400,
        color:'var(--color-on-surface)',
        wordBreak:'break-word',
      }}>
        {message}
      </p>
    </div>
  );
}
ChatMessageUser.displayName = 'Chat Message / User';
export default ChatMessageUser;
