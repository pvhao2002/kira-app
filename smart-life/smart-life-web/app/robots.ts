import type {MetadataRoute} from 'next';
import {site} from '@/lib/site';

/** Crawling stays open so crawlers can read noindex; robots.txt is not a security control (spec §10.3). */
export default function robots(): MetadataRoute.Robots {
  return {rules: [{userAgent: '*', allow: '/'}], host: site.origin};
}
