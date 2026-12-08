import { renderPublishedLayout } from '@/published-layout';

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  return renderPublishedLayout(request, slug, 'proposal');
}
