const express = require('express');
const http    = require('http');
const { Server } = require('socket.io');
const path    = require('path');

const app    = express();
const server = http.createServer(app);
const io     = new Server(server);

// --- 路由設定 ---
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'molopolyonlinegame.html'));
});
app.use(express.static(__dirname));

// --- 遊戲邏輯變數 ---
let gameState = {
    players: [],
    questions: [],
    chanceQuestions:  [],   // 機會題庫
    destinyQuestions: [],   // 命運題庫
    currentPlayerIndex: 0,
    landStatus: Array(40).fill(null).map(() => ({ ownerId: null, currentPrice: 0 }))
};

// --- Socket.io 通訊邏輯 ---
io.on('connection', (socket) => {
    console.log('新玩家連線:', socket.id);

    // 1. 玩家加入大廳
    socket.on('player_join', (data) => {
        const icons  = ["🚢", "✈️", "🚗", "🚀", "🛸"];
        const colors = ["#ef4444", "#3b82f6", "#10b981", "#f59e0b", "#8b5cf6"];

        const newPlayer = {
            id:         socket.id,
            name:       data.name,
            icon:       icons[gameState.players.length % icons.length],
            color:      colors[gameState.players.length % colors.length],
            pos:        0,
            money:      15000,   // 初始金額
            isSkipping: false,
            lands:      0
        };

        gameState.players.push(newPlayer);
        io.emit('update_lobby', gameState.players);
    });

    // 2. 房主開始遊戲（同時傳送機會/命運題庫）
    socket.on('request_start', (data) => {
        gameState.questions        = data.questions        || [];
        gameState.chanceQuestions  = data.chanceQuestions  || [];
        gameState.destinyQuestions = data.destinyQuestions || [];

        io.emit('game_start', {
            players:          gameState.players,
            questions:        gameState.questions,
            chanceQuestions:  gameState.chanceQuestions,
            destinyQuestions: gameState.destinyQuestions,
            currentPlayerIndex: gameState.currentPlayerIndex
        });
    });

    // 3. 擲骰子同步
    socket.on('action_roll', (data) => {
        io.emit('sync_roll', {
            roll:        data.roll,
            playerIndex: gameState.currentPlayerIndex
        });
    });

    // 4. 更新遊戲狀態（買地、收租、收購、答題後同步）
    socket.on('sync_game_data', (data) => {
        gameState.players    = data.players;
        gameState.landStatus = data.landStatus;
        io.emit('update_game_state', {
            players:    gameState.players,
            landStatus: gameState.landStatus,
            pos:        data.pos
        });
    });

    // 5. 切換下一個玩家
    socket.on('request_next', () => {
        gameState.currentPlayerIndex =
            (gameState.currentPlayerIndex + 1) % gameState.players.length;
        io.emit('next_turn_sync', gameState.currentPlayerIndex);
    });

    // 6. 遊戲結束廣播（前端觸發，後端轉發給所有人）
    socket.on('game_over_broadcast', (data) => {
        const host = gameState.players[0];
        io.emit('game_over_sync', {
            players:    data.players,
            landStatus: data.landStatus,
            winnerId:   data.winnerId,
            loserId:    data.loserId,
            hostId:     host ? host.id : null,
        });
    });

    // 7. 房主重新開始遊戲（只有房主才能觸發）
    socket.on('request_restart', () => {
        // 只有第一位玩家（房主）才能重新開始
        if (gameState.players.length === 0 || gameState.players[0].id !== socket.id) return;

        // 重置每位玩家狀態
        gameState.players = gameState.players.map(p => ({
            ...p,
            pos:        0,
            money:      15000,
            isSkipping: false,
            lands:      0
        }));
        // 重置回合（landStatus 不送，讓前端從 boardData 重建正確初始價格）
        gameState.currentPlayerIndex = 0;

        io.emit('game_start', {
            players:            gameState.players,
            questions:          gameState.questions,
            chanceQuestions:    gameState.chanceQuestions,
            destinyQuestions:   gameState.destinyQuestions,
            currentPlayerIndex: gameState.currentPlayerIndex
            // landStatus 刻意不送，前端會從 boardData 重建
        });
    });

    // 8. 玩家離線
    socket.on('disconnect', () => {
        console.log('玩家離線:', socket.id);
        gameState.players = gameState.players.filter(p => p.id !== socket.id);
        io.emit('update_lobby', gameState.players);
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`-----------------------------------------`);
    console.log(`MOLOPOLY 伺服器已啟動！`);
    console.log(`電腦瀏覽請輸入: http://localhost:${PORT}`);
    console.log(`-----------------------------------------`);
});