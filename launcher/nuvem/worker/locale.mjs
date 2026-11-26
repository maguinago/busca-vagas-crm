export function cookieValue(request, name) {
  return (request.headers.get('Cookie') || '').split(/;\s*/)
    .find(cookie => cookie.startsWith(name + '='))?.slice(name.length + 1) || '';
}

export function languageCookie(language) {
  return `crm-lang=${language}; Path=/; Secure; SameSite=Lax; Max-Age=31536000`;
}

export function localeFor(request) {
  const selected = new URL(request.url).searchParams.get('lang') || cookieValue(request, 'crm-lang');
  if (selected === 'pt-BR' || selected === 'en') return selected;
  const languages = (request.headers.get('Accept-Language') || '').split(',').map(item => {
    const [tag, weight = 'q=1'] = item.trim().split(';');
    return [tag.toLowerCase().split('-')[0], Number(weight.trim().slice(2))];
  }).filter(([tag, weight]) => ['en', 'pt'].includes(tag) && weight > 0);
  return languages.sort((a, b) => b[1] - a[1])[0]?.[0] === 'pt' ? 'pt-BR' : 'en';
}
