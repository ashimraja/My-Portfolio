import type { AfterHoursContent } from '@/types'

/** Built-in After Hours content, used until this section is saved from the dashboard. */
export const afterHours: AfterHoursContent = {
  kicker: 'After Hours',
  headline: ['Things I build', 'when nobody', 'asked me to.'],
  text: 'The office is closed. This is what I build with the lights on — side projects, tools and experiments that never made it into a ticket.',
  cta: { primary: 'Get in touch', secondary: 'See what I built' },
  lampHint: 'Move the light',
  projectsTitle: 'Side projects',
  /** Add your after-office projects here — the Side projects section appears automatically once there is at least one. */
  projects: [
    {
      kind: 'web',
      title: 'Forever',
      blurb: 'A full-stack clothing store: a storefront for shoppers, an admin panel to run it, and one API behind both.',
      year: '2024',
      status: 'Live',
      tech: ['React', 'Tailwind CSS', 'Node.js', 'Express', 'MongoDB', 'Stripe', 'Cloudinary'],
      href: '',
      highlights: ['Search, filters and sorting', 'Cart and accounts', 'Stripe and cash on delivery', 'Order status updates'],
      panels: [
        { label: 'Storefront', href: 'https://forever-ecommerce-ashim.vercel.app/', text: 'Browse the collection, fill a cart, check out and follow your orders.', image: '/after-hours/forever-storefront.jpg' },
        { label: 'Admin panel', href: 'https://forever-ecommerce-admin-panel-ashim.vercel.app/', text: 'Add and remove products, see every order and update its status. Sign-in required.', image: '/after-hours/forever-admin.jpg' },
      ],
    },
  ],
}
