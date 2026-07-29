/*
GreenToken 品牌标识（首页专用）

以内联 SVG 复刻品牌 logo：开口的绿色循环环 + 箭头、两条圆角文本条、一个橙色圆点。
使用内联 SVG 而非位图，便于在不同尺寸、深浅色主题下保持清晰。
*/

import React from 'react';

// 品牌色板，同时在 greentoken.css 中以 CSS 变量提供给其它元素使用
export const GT_COLORS = {
  deep: '#12886A',
  mint: '#3ECF8E',
  amber: '#F0A045',
};

const GreenTokenLogo = ({ size = 40, className = '', animated = false }) => (
  <svg
    width={size}
    height={size}
    viewBox='0 0 64 64'
    fill='none'
    xmlns='http://www.w3.org/2000/svg'
    className={`${animated ? 'gt-logo-spin' : ''} ${className}`}
    role='img'
    aria-label='GreenToken'
  >
    {/* 循环环：右侧开口，象征算力的循环复用 */}
    <path
      d='M47.1 15.8 A22.2 22.2 0 1 0 49.5 45.7'
      stroke={GT_COLORS.deep}
      strokeWidth='9'
      strokeLinecap='round'
      fill='none'
    />
    {/* 环端的箭头，朝下收口，指向顺时针方向 */}
    <path d='M45.0 18.0 L56.5 19.0 L51.5 29.5 Z' fill={GT_COLORS.deep} />
    {/* 内部两条圆角条：代表 token 流 */}
    <rect x='18' y='23.8' width='28' height='7.4' rx='3.7' fill={GT_COLORS.mint} />
    <rect x='18' y='34.4' width='19' height='7.4' rx='3.7' fill={GT_COLORS.mint} />
    {/* 橙色圆点：当前正在生成的 token */}
    <circle cx='42.3' cy='38.1' r='3.6' fill={GT_COLORS.amber} />
  </svg>
);

export default GreenTokenLogo;
