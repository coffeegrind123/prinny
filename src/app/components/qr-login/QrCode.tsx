import { useEffect, useState } from 'react';
import { Box, Spinner } from 'folds';
import QRCode from 'qrcode';

type QrCodeProps = {
  /** The raw payload. MSC4108 codes are binary, so they go in one byte-mode segment. */
  data: Uint8Array;
  size: number;
  label: string;
};

/**
 * A QR code as an image. Dark on white whatever the theme: scanners expect dark modules on a
 * light ground, and the white margin is the quiet zone they need to find the code.
 */
export function QrCode({ data, size, label }: QrCodeProps) {
  const [src, setSrc] = useState<string>();

  useEffect(() => {
    let live = true;
    setSrc(undefined);
    QRCode.toDataURL([{ data, mode: 'byte' }], {
      errorCorrectionLevel: 'L',
      margin: 4,
      width: size * window.devicePixelRatio,
      color: { dark: '#000000', light: '#ffffff' },
    })
      .then((url) => {
        if (live) setSrc(url);
      })
      .catch((err) => console.error('[qr-login] could not draw the QR code', err));
    return () => {
      live = false;
    };
  }, [data, size]);

  return (
    <Box
      justifyContent="Center"
      alignItems="Center"
      style={{ width: size, height: size, background: '#ffffff', borderRadius: 8 }}
    >
      {src ? (
        <img src={src} alt={label} width={size} height={size} style={{ display: 'block' }} />
      ) : (
        <Spinner size="400" />
      )}
    </Box>
  );
}
