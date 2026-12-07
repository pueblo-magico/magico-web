export const payloadBasePath = process.env.NEXT_PUBLIC_PAYLOAD_BASE_PATH ?? '';

export function payloadPath(path: string) {
  return payloadBasePath + path;
}
