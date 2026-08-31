import QRCode from "qrcode";

const QR_OPTIONS = {
  errorCorrectionLevel: "M" as const,
  margin: 2,
  width: 280,
  color: {
    dark: "#25282D",
    light: "#FFFFFF",
  },
};

export async function qrToDataUrl(token: string): Promise<string> {
  return QRCode.toDataURL(token, QR_OPTIONS);
}

export async function qrToPngBuffer(token: string): Promise<Buffer> {
  return QRCode.toBuffer(token, QR_OPTIONS);
}
