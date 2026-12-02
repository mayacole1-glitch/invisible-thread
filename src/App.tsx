import { useEffect } from 'react';
import { Layout } from './components/Layout';
import { useRoute } from './lib/router';
import { Admin } from './screens/Admin';
import { Calibrate } from './screens/Calibrate';
import { Card } from './screens/Card';
import { Export } from './screens/Export';
import { Home } from './screens/Home';
import { NotFound } from './screens/NotFound';
import { Reveal } from './screens/Reveal';
import { RouteScreen } from './screens/RouteScreen';
import { Station } from './screens/Station';

const TITLES: Record<string, string> = {
  home: 'Invisible Thread',
  card: 'Reading card',
  calibrate: 'Tuning In',
  route: 'Your constellation',
  station: 'Station',
  reveal: 'Blind box',
  export: 'Export',
  admin: 'Admin',
  notFound: 'Not found',
};

export function App() {
  const route = useRoute();

  useEffect(() => {
    document.title = `${TITLES[route.name]} · Invisible Thread`;
    window.scrollTo(0, 0);
  }, [route.name, route.path]);

  let screen;
  switch (route.name) {
    case 'home': screen = <Home />; break;
    case 'card': screen = <Card cardId={route.params.cardId} />; break;
    case 'calibrate': screen = <Calibrate />; break;
    case 'route': screen = <RouteScreen />; break;
    case 'station': screen = <Station stationId={route.params.stationId} />; break;
    case 'reveal': screen = <Reveal />; break;
    case 'export': screen = <Export />; break;
    case 'admin': screen = <Admin />; break;
    default: screen = <NotFound />;
  }

  // key forces the enter animation on each screen change
  return <Layout><div key={route.path} className="screen-enter">{screen}</div></Layout>;
}
