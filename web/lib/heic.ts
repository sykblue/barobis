// 아이폰 사진(HEIC)은 크롬과 엣지가 열지 못한다. 파일 머리의 표시를 보고 HEIC 이면 이 기기 안에서 JPEG 로 바꾼다.

export async function isHeic(f: Blob): Promise<boolean> {
  const b = new Uint8Array(await f.slice(0, 12).arrayBuffer());
  const s = String.fromCharCode(...b.slice(4, 12));
  return /^ftyp(heic|heix|hevc|hevx|heim|heis|mif1|msf1)/.test(s);
}

/** 바꾸는 도구는 HEIC 사진을 올렸을 때만 받는다 */
export async function toJpeg(f: Blob): Promise<Blob> {
  const { default: heic2any } = await import("heic2any");
  const out = await heic2any({ blob: f, toType: "image/jpeg", quality: 0.92 });
  return Array.isArray(out) ? out[0] : out;
}

export const isPhoto = (f: File) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name);
