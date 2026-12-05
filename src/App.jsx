import { lazy, Suspense, useState, useEffect } from 'react';
import RegistrationPage from './components/RegistrationPage.jsx';
import {
  saveVisitorSession,
  loadVisitorSession,
  clearVisitorSession,
} from './utils/visitorSession.js';
import {
  cleanupLegacySharedConversations,
  saveActiveConversationId,
} from './utils/conversationStore.js';

const HomeScreen = lazy(() => import('./components/HomeScreen.jsx'));

function getInitialView() {
  if (typeof window !== 'undefined') {
    cleanupLegacySharedConversations();
    const restored = loadVisitorSession();
    if (restored) {
      return {
        page: 'home',
        visitorName: restored.visitorName,
        registrationId: restored.registrationId,
      };
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'chat' || params.get('name')) {
      return {
        page: 'home',
        visitorName: params.get('name') || '',
        registrationId: '',
      };
    }
  }
  return { page: 'register', visitorName: '', registrationId: '' };
}

export default function App() {
  const [view, setView] = useState(getInitialView);

  useEffect(() => {
    const handlePopState = () => {
      setView(getInitialView());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleRegistrationSuccess = ({ visitorName, registrationId }) => {
    saveVisitorSession({ registrationId, visitorName });
    saveActiveConversationId(registrationId, null);

    if (typeof window !== 'undefined' && window.location.pathname !== '/chat') {
      window.history.pushState({ page: 'home' }, '', '/chat');
    }

    setView({
      page: 'home',
      visitorName,
      registrationId,
    });
  };

  const handleExitSession = () => {
    clearVisitorSession();

    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.pushState({ page: 'register' }, '', '/');
    }

    setView({
      page: 'register',
      visitorName: '',
      registrationId: '',
    });
  };

  if (view.page === 'home') {
    return (
      <Suspense fallback={<div className="nlx-shell" />}>
        <HomeScreen
          key={view.registrationId || 'guest'}
          visitorName={view.visitorName}
          registrationId={view.registrationId}
          onExit={handleExitSession}
        />
      </Suspense>
    );
  }

  return <RegistrationPage onSuccess={handleRegistrationSuccess} />;
}
