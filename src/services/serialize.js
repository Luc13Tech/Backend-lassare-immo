// Ce que le public a le droit de voir

export function publicMedia(m) {
  return { id: m._id, url: m.url, type: m.type, caption: m.caption, step: m.step, width: m.width, height: m.height };
}

export function lotSummary(lots = []) {
  const s = { total: lots.length, disponible: 0, option: 0, reserve: 0, vendu: 0, priceMin: null };
  for (const l of lots) {
    s[l.status] = (s[l.status] || 0) + 1;
    if (l.status === 'disponible' && !l.priceOnRequest && l.price != null) s.priceMin = s.priceMin == null ? l.price : Math.min(s.priceMin, l.price);
  }
  return s;
}

export function publicProjectCard(p, lots) {
  const cover = p.media?.find((m) => m.type === 'image') || p.media?.[0];
  return {
    id: p._id,
    slug: p.slug,
    group: p.group,
    type: p.type,
    phase: p.phase,
    title: p.title,
    labels: p.labels,
    location: p.location,
    district: p.district,
    summary: p.summary,
    offer: p.offer,
    progress: p.progress,
    cover: cover ? publicMedia(cover) : null,
    mediaCount: { images: p.media?.filter((m) => m.type === 'image').length || 0, videos: p.media?.filter((m) => m.type === 'video').length || 0 },
    featured: p.featured,
    lots: lots ? lotSummary(lots) : undefined,
    legacySlug: p.seo?.legacySlug || undefined,
  };
}

export function publicProject(p) {
  return {
    ...publicProjectCard(p),
    description: p.description,
    features: p.features,
    specs: p.specs,
    amenities: p.amenities,
    media: (p.media || []).map(publicMedia),
    videoTour: p.videoTour,
    steps: (p.steps || []).map((s) => ({ key: s.key, title: s.title, status: s.status, date: s.date })),
    editorial: p.editorial,
    seo: p.seo,
    geo: p.geo,
    city: p.city,
    updatedAt: p.updatedAt,
  };
}

export function publicLot(l) {
  return {
    id: l._id,
    ref: l.ref,
    floor: l.floor,
    typology: l.typology,
    surface: l.surface,
    rooms: l.rooms,
    bedrooms: l.bedrooms,
    bathrooms: l.bathrooms,
    orientation: l.orientation,
    features: l.features,
    price: l.priceOnRequest ? null : l.price,
    priceOnRequest: l.priceOnRequest,
    rentPerMonth: l.rentPerMonth,
    status: l.status,
    plan: l.plan?.url ? publicMedia(l.plan) : null,
  };
}

export function publicUpdate(u) {
  return {
    id: u._id,
    title: u.title,
    message: u.message,
    stepKey: u.stepKey,
    progress: u.progress,
    media: (u.media || []).map(publicMedia),
    publishedAt: u.publishedAt,
  };
}

export const floorLabel = (f) => (f === 0 ? 'RDC' : f < 0 ? `Sous-sol ${-f}` : `R+${f}`);
