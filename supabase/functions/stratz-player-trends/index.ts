import { createStratzPlayerTrendsHandler } from './handler.ts'

Deno.serve(createStratzPlayerTrendsHandler({ token: Deno.env.get('STRATZ_API_TOKEN') }))
