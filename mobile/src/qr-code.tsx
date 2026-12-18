import qrcode from 'qrcode-generator';
import { useMemo } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

/** A QR code for `text`, drawn as one shape. It stays black on white so cameras can read it in any theme. */
export function QrCode({ text, size = 220 }: { text: string; size?: number }) {
  const { n, path } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) if (qr.isDark(r, c)) d += `M${c + 4},${r + 4}h1v1h-1z`;
    return { n: count, path: d };
  }, [text]);
  const side = n + 8; // the standard white margin, 4 modules each side
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${side} ${side}`} accessibilityRole="image">
      <Rect width={side} height={side} fill="#ffffff" />
      <Path d={path} fill="#111111" />
    </Svg>
  );
}
