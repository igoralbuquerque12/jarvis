import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';

const NAV_ITEMS = [
  { to: '/configuracoes/api', label: 'Chaves de API' },
  { to: '/configuracoes/sentinela', label: 'Sentinela' },
  { to: '/configuracoes/conhecimento', label: 'Conhecimento' },
  { to: '/configuracoes/apps-conectados', label: 'Apps conectados' },
  { to: '/configuracoes/documentacao', label: 'Documentação' },
];

export function SettingsNav() {
  const { pathname } = useLocation();
  const tabsRef = useRef<HTMLElement>(null);

  // On narrow screens the tab strip scrolls sideways: bring the active tab
  // into view instead of leaving it cut at the edge.
  useEffect(() => {
    tabsRef.current
      ?.querySelector('.section-nav__tab--active')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [pathname]);

  return (
    <div className="section-nav">
      <nav ref={tabsRef} className="section-nav__tabs" aria-label="Configurações">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              isActive
                ? 'section-nav__tab section-nav__tab--active'
                : 'section-nav__tab'
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
