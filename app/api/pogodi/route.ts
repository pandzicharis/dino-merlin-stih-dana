import { quizPool } from '@/lib/quiz'

/** Pitanja za Pogodi pjesmu — iz tekstova u repou, statično (CDN); telefon ih uzme kad se igra otvori. */
export const dynamic = 'force-static'

export function GET() {
  return Response.json(quizPool())
}
