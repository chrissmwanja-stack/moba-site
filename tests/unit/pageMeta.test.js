import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from '../../src/lib/contentModel.js'
import { newsSlug } from '../../src/lib/news.js'
import { meta, metaFor, titleFor, isKnownPath, defaultDescription } from '../../src/lib/pageMeta.js'

const content = build(null)

test('every fixed page has a title and the home page title stands alone', () => {
  assert.ok(Object.keys(meta).length > 10)
  assert.equal(titleFor('/', meta['/']), meta['/'].title)
  assert.equal(titleFor('/news', meta['/news']), 'News & Events | MOBA')
  assert.ok(defaultDescription.length > 40)
})

test('a news story uses its own title, summary and picture', () => {
  const item = content.news.find(n => n.image) || content.news[0]
  const m = metaFor(`/news/${newsSlug(item)}`, content.news, content.projects, content.archives)
  assert.equal(m.title, item.title)
  assert.ok(m.description.length <= 160)
  assert.equal(m.image, item.image)
  assert.equal(m.type, 'article')
})

test('an unknown detail slug has no metadata, and a missing page is not a known path', () => {
  assert.equal(metaFor('/news/nothing-here', content.news, content.projects, content.archives), undefined)
  assert.equal(metaFor('/not-a-page', [], [], []), undefined)
  assert.equal(titleFor('/not-a-page', undefined), 'Page not found | MOBA')
  assert.equal(isKnownPath('/not-a-page'), false)
  assert.equal(isKnownPath('/news/'), true) // same page as /news
  assert.equal(isKnownPath('/news/a/b'), false)
})

test('fixed pages, staff screens and detail pages are known paths', () => {
  for (const path of ['/', '/store', '/store/', '/member/login', '/admin/content', '/news/any-slug', '/projects/any', '/archives/any']) {
    assert.equal(isKnownPath(path), true, path)
  }
})
