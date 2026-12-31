import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  turbopack: {},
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
