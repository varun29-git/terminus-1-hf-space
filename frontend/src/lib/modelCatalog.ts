export type TerminusQuantVariant = 'q4_0' | 'q4_k_m' | 'q8_0';
export const MODEL_SOURCE_SHA256 = '900899e5cdd8f4693f6d921c8c783b01f4806fd62e3040086be596fc11e38ab5';
const base = (import.meta.env.VITE_MODEL_CDN_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
export const TERMINUS_GGUF_PRESETS: Record<TerminusQuantVariant, {
  fileName: string; url: string; label: string; sizeLabel: string; sizeBytes: number; sha256: string;
}> = {
  q4_0: {
    fileName: 'terminus-1-900899e5cdd8-q4_0.gguf',
    url: base ? `${base}/Terminus-1-Q4_0.gguf` : '',
    label: 'Q4 · Fast', sizeLabel: '1.14 GiB', sizeBytes: 1224767168,
    sha256: 'adb14ffda41897ebdc2299b4a8c7b44396b24b68a04755ef0d319cd9bba492e4',
  },
  q4_k_m: {
    fileName: 'terminus-1-900899e5cdd8-q4_k_m.gguf',
    url: base ? `${base}/Terminus-1-Q4_K_M.gguf` : '',
    label: 'Q4M · Recommended', sizeLabel: '1.21 GiB', sizeBytes: 1296676544,
    sha256: 'c67ce84464c73090ed1d0feceef1ced5b16b582f335180b304c2581555aa7ca4',
  },
  q8_0: {
    fileName: 'terminus-1-900899e5cdd8-q8_0.gguf',
    url: base ? `${base}/Terminus-1-Q8_0.gguf` : '',
    label: 'Q8 · Higher precision', sizeLabel: '1.81 GiB', sizeBytes: 1944319680,
    sha256: 'ef7b1cbd8db84469f8c70ab1a7c01c42601c450dc71023bbaf0d3e01bed97313',
  },
};
export const TERMINUS_QUANT_VARIANTS: TerminusQuantVariant[] = ['q4_k_m', 'q4_0', 'q8_0'];
export function quantVariantForFileName(name: string | null | undefined): TerminusQuantVariant {
  const n = name?.toLowerCase() ?? '';
  return n.includes('q8_0') ? 'q8_0' : n.includes('q4_k_m') ? 'q4_k_m' : 'q4_0';
}
