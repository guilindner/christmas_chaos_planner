import { useEffect } from 'react';
import { useStore, connect } from './net.js';
import { Login } from './ui/Login.jsx';
import { Game } from './ui/Game.jsx';

export function App() {
  const token = useStore(s => s.token);
  useEffect(() => { if (token) connect(); }, [token]);
  return token ? <Game /> : <Login />;
}
