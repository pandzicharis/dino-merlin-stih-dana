import { concerts } from '@/lib/concerts'

/** Koncerti s dinomerlin.com/live — osvježi se najviše jednom u šest sati. */
export const revalidate = 21600

export async function GET() {
  return Response.json(await concerts())
}
