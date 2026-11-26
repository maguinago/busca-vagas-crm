export function cookieValue(request, name) {
  return (request.headers.get('Cookie') || '').split(/;\s*/)
    .find(cookie => cookie.startsWith(name + '='))?.slice(name.length + 1) || '';
}

export function languageCookie(language) {
  return `crm-lang=${language}; Path=/; Secure; SameSite=Lax; Max-Age=31536000`;
}

export function pageTheme(request) {
  const value = cookieValue(request, 'crm-theme');
  return ['light', 'dark'].includes(value) ? value : 'system';
}

const darkPageColors = 'color-scheme:dark;--page:#101824;--panel:#172232;--ink:#edf2fa;--edge:#344359;--link:#b6c8ff;--alert:#f49bae';
export const pageThemeStyles = `
  :root{color-scheme:light;--page:#f0f4f3;--panel:#fff;--ink:#152b35;--edge:#cbd8d4;--link:#155a50;--alert:#982a27}
  :root[data-theme="dark"]{${darkPageColors}}
  @media(prefers-color-scheme:dark){:root[data-theme="system"]{${darkPageColors}}}
  :root{background:var(--page);color:var(--ink)} main{background:var(--panel);border-color:var(--edge)}
  main a,nav a,.visitor{color:var(--link)} [role="alert"]{color:var(--alert)}
`;

export function localeFor(request) {
  const selected = new URL(request.url).searchParams.get('lang') || cookieValue(request, 'crm-lang');
  if (selected === 'pt-BR' || selected === 'en') return selected;
  const languages = (request.headers.get('Accept-Language') || '').split(',').map(item => {
    const [tag, weight = 'q=1'] = item.trim().split(';');
    return [tag.toLowerCase().split('-')[0], Number(weight.trim().slice(2))];
  }).filter(([tag, weight]) => ['en', 'pt'].includes(tag) && weight > 0);
  return languages.sort((a, b) => b[1] - a[1])[0]?.[0] === 'pt' ? 'pt-BR' : 'en';
}
