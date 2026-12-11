/**
 * Service Worker — Meu Diário de Leitura
 * Estratégia: Cache-First para o App Shell (HTML, CSS, JS, Manifest e Ícones).
 * Garante funcionamento 100% offline após o primeiro carregamento.
 */

const CACHE_NAME = 'diario-leitura-v18';

// Arquivos essenciais que compõem a casca (App Shell) do aplicativo
const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './style.css?v=16',
  './app.js?v=17',
  './manifest.json',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

// Evento de instalação: baixa e armazena todos os arquivos essenciais no cache
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(APP_SHELL_ASSETS);
    })
  );
  // Ativa imediatamente o novo Service Worker sem esperar abas antigas fecharem
  self.skipWaiting();
});

// Evento de ativação: limpa caches de versões antigas para evitar lixo no dispositivo
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((oldName) => caches.delete(oldName))
      );
    })
  );
  self.clients.claim();
});

// Evento de interceptação de rede: responde do cache primeiro e recorre à rede se necessário
self.addEventListener('fetch', (event) => {
  // Ignora requisições que não sejam GET (ex: extensões ou POSTs)
  if (event.request.method !== 'GET') return;

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }

      return fetch(event.request)
        .then((networkResponse) => {
          // Armazena dinamicamente apenas respostas válidas da mesma origem
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            networkResponse.type === 'basic'
          ) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseClone);
            });
          }
          return networkResponse;
        })
        .catch(() => {
          // Fallback para navegação offline caso a URL exata não esteja no cache
          if (event.request.mode === 'navigate') {
            return caches.match('./index.html');
          }
        });
    })
  );
});
