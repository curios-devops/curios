import { describe, it, expect } from 'vitest';
import { mapOctenResults } from './octenService';

describe('mapOctenResults', () => {
  // The image carousel shows the pictures of the pages listed as sources.
  it('turns each page into a source and its cover + inline images into images, deduped', () => {
    const { web, images } = mapOctenResults([
      {
        title: 'Sismo en Cabrero',
        url: 'https://www.infobae.com/a',
        highlight: 'Un sismo de magnitud 4...',
        cover_image: { url: 'https://img/cover.jpg', description: '' },
        images: [{ url: 'https://img/cover.jpg' }, { url: 'https://img/2.jpg', description: 'El epicentro' }],
      },
      { title: '', url: 'https://skip.me' },
    ]);
    expect(web).toEqual([{ title: 'Sismo en Cabrero', url: 'https://www.infobae.com/a', snippet: 'Un sismo de magnitud 4...', content: 'Un sismo de magnitud 4...', image: 'https://img/cover.jpg' }]);
    expect(images.map((i) => i.url)).toEqual(['https://img/cover.jpg', 'https://img/2.jpg']);
    expect(images[0]).toMatchObject({ title: 'Sismo en Cabrero', source: 'infobae.com' });
    expect(images[1].title).toBe('El epicentro');
  });
});
