import { supabase } from './supabase'

export async function getSignedUrl(bucket: 'school-assets' | 'student-photos', path: string | null | undefined): Promise<string | null> {
  if (!path) return null
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 3600)
  if (error || !data?.signedUrl) return null
  return data.signedUrl
}

export async function getSignedUrlsMap(
  bucket: 'school-assets' | 'student-photos',
  paths: (string | null | undefined)[],
): Promise<Record<string, string>> {
  const unique = Array.from(new Set(paths.filter((p): p is string => Boolean(p))))
  if (unique.length === 0) return {}
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(unique, 3600)
  if (error || !data) return {}
  const map: Record<string, string> = {}
  for (const item of data) {
    if (item.path && item.signedUrl) map[item.path] = item.signedUrl
  }
  return map
}
