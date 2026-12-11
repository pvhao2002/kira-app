import { describe, expect, it } from 'vitest';
import { href, parseRoute, type Route } from './router';

describe('parseRoute', () => {
  it.each<[string, Route]>([
    ['', { name: 'home' }],
    ['#/', { name: 'home' }],
    ['#/c/java', { name: 'category', category: 'java' }],
    ['#/c/nau-an?tag=b%E1%BA%BFp', { name: 'category', category: 'nau-an', tag: 'bếp' }],
    ['#/c/meo-vat?q=%20pin%20', { name: 'category', category: 'meo-vat', query: 'pin' }],
    ['#/c/unknown', { name: 'not-found' }],
    ['#/p/two-sum', { name: 'post', id: 'two-sum' }],
    ['#/p/%E0%A4%A', { name: 'post', id: '%E0%A4%A' }],
    ['#/tim?q=phở', { name: 'search', query: 'phở' }],
    ['#/tim', { name: 'search', query: '' }],
    ['#/da-luu', { name: 'saved' }],
    ['#/luyen-tap', { name: 'practice' }],
    ['#/trac-nghiem', { name: 'quiz' }],
    ['#/ngau-nhien', { name: 'random' }],
    ['#/p/a/b', { name: 'not-found' }],
    ['#/whatever', { name: 'not-found' }],
  ])('%s', (hash, expected) => expect(parseRoute(hash)).toEqual(expected));
});

describe('href', () => {
  it.each<Route>([
    { name: 'home' },
    { name: 'category', category: 'tieng-anh' },
    { name: 'category', category: 'nau-an', tag: 'bếp', query: 'cá kho' },
    { name: 'post', id: 'two-sum' },
    { name: 'search', query: 'tiếng anh' },
    { name: 'saved' },
    { name: 'practice' },
    { name: 'quiz' },
    { name: 'random' },
  ])('round-trips %o', (route) => expect(parseRoute(href(route))).toEqual(route));
});
