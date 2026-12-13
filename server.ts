import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GameSimulation } from './src/game/simulation.ts';
import type { Difficulty, WeaponId, WeaponUpgradeLevels } from './src/game/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface ClientConn {
  ws: WebSocket;
  lobbyId: string;
  playerId: string;
  playerName: string;
}

interface CoopRoom {
  lobbyId: string;
  sim: GameSimulation;
  clients: Map<string, ClientConn>;
  tickHandle: ReturnType<typeof setInterval>;
  lastTime: number;
}

const rooms = new Map<string, CoopRoom>();

function getOrCreateRoom(lobbyId: string, difficulty: Difficulty): CoopRoom {
  let room = rooms.get(lobbyId);
  if (room) return room;

  const sim = new GameSimulation(difficulty, true);
  const clients = new Map<string, ClientConn>();
  const newRoom: CoopRoom = {
    lobbyId,
    sim,
    clients,
    lastTime: Date.now(),
    tickHandle: setInterval(() => {
      const now = Date.now();
      const dt = Math.min(0.08, (now - newRoom.lastTime) / 1000);
      newRoom.lastTime = now;
      sim.step(dt);

      const snapshot = sim.getSnapshot();
      const payload = JSON.stringify({
        type: 'snapshot',
        snapshot,
        missionDelta: sim.missionDelta,
      });

      for (const client of clients.values()) {
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.send(payload);
        }
      }
    }, 50),
  };

  rooms.set(lobbyId, newRoom);
  return newRoom;
}

function cleanupClient(conn: ClientConn | null): void {
  if (!conn) return;
  const room = rooms.get(conn.lobbyId);
  if (!room) return;
  room.clients.delete(conn.playerId);
  room.sim.removePlayer(conn.playerId);

  if (room.clients.size === 0) {
    clearInterval(room.tickHandle);
    rooms.delete(conn.lobbyId);
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', activeRooms: rooms.size });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let currentConn: ClientConn | null = null;

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type: string;
          lobbyId?: string;
          playerId?: string;
          playerName?: string;
          difficulty?: Difficulty;
          upgrades?: WeaponUpgradeLevels;
          moveX?: number;
          moveZ?: number;
          yaw?: number;
          sprint?: boolean;
          firing?: boolean;
          action?: string;
          weaponId?: WeaponId;
          item?: WeaponId | 'ammo' | 'medkit' | 'grenade' | 'turret' | 'armor';
          text?: string;
        };

        if (msg.type === 'join' && msg.lobbyId && msg.playerId) {
          if (currentConn) cleanupClient(currentConn);
          const room = getOrCreateRoom(msg.lobbyId, msg.difficulty || 'standard');
          const safeName = (msg.playerName || 'Survivor').slice(0, 32);
          currentConn = {
            ws,
            lobbyId: msg.lobbyId,
            playerId: msg.playerId,
            playerName: safeName,
          };
          room.clients.set(msg.playerId, currentConn);
          if (!room.sim.players.has(msg.playerId)) {
            room.sim.addPlayer(msg.playerId, safeName, msg.upgrades);
          }
          ws.send(JSON.stringify({ type: 'joined', playerId: msg.playerId, lobbyId: msg.lobbyId }));
        } else if (msg.type === 'input' && currentConn) {
          const room = rooms.get(currentConn.lobbyId);
          if (!room) return;
          room.sim.setPlayerInput(currentConn.playerId, {
            moveX: Number(msg.moveX) || 0,
            moveZ: Number(msg.moveZ) || 0,
            yaw: Number(msg.yaw) || 0,
            sprint: Boolean(msg.sprint),
            firing: Boolean(msg.firing),
          });
        } else if (msg.type === 'action' && currentConn) {
          const room = rooms.get(currentConn.lobbyId);
          if (!room) return;
          const pid = currentConn.playerId;
          if (msg.action === 'reload') room.sim.triggerReload(pid);
          else if (msg.action === 'switchWeapon' && msg.weaponId) room.sim.switchWeapon(pid, msg.weaponId);
          else if (msg.action === 'medkit') room.sim.useMedkit(pid);
          else if (msg.action === 'grenade') room.sim.throwGrenade(pid);
          else if (msg.action === 'turret') room.sim.deployTurret(pid);
          else if (msg.action === 'dash') room.sim.dashPlayer(pid);
          else if (msg.action === 'interact') room.sim.interact(pid);
          else if (msg.action === 'buy' && msg.item) room.sim.purchaseArmoryItem(pid, msg.item);
          else if (msg.action === 'toggleFlashlight') {
            const p = room.sim.players.get(pid);
            if (p) p.flashlightOn = !p.flashlightOn;
          }
        } else if (msg.type === 'chat' && currentConn && msg.text) {
          const room = rooms.get(currentConn.lobbyId);
          if (!room) return;
          const cleanText = msg.text.trim().slice(0, 140);
          if (!cleanText) return;
          room.sim.events.push({
            id: `chat_${Date.now()}_${Math.random()}`,
            kind: 'chat',
            sender: currentConn.playerName,
            text: cleanText,
          });
        }
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      cleanupClient(currentConn);
      currentConn = null;
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
