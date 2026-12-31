import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  turbopack: {},
  // The search API reads the index from disk, so it has to travel with it.
  outputFileTracingIncludes: {
    '/api/inscriptions': ['./public/data/index/*.json'],
    '/api/inscriptions/values': ['./public/data/index/*.json'],
  },
  // An inscription as RDF: /inscription/EDCS-26500905.ttl or .jsonld
  rewrites: async () => ({
    beforeFiles: [
      {
        source: '/inscription/:id(EDCS-\\d{8}).:format(ttl|jsonld)',
        destination: '/api/rdf/:id.:format',
      },
    ],
    afterFiles: [],
    fallback: [],
  }),
}

export default nextConfig
