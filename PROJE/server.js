const express = require('express');
const bodyParser = require('body-parser');
const path = require('path');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- VERİTABANI (RAM) ---
let users = [];
let transactions = [];
let redeemCodes = [];

// Admin Hesabı (Giriş: admin / 123)
users.push({
    id: 1, username: 'admin', password: '123', phone: '555',
    chips: 100000000, level: 99, isAdmin: true, refCode: 'BOSS', history: [],
    tutorials: { welcome: true, aviator: true, mines: true, cup: true },
    referrals: [], usedCodes: []
});

// --- AYARLAR ---
let globalSettings = {
    bankName: 'Garanti BBVA',
    bankHolder: 'Nexus Teknoloji A.Ş.',
    bankIban: 'TR12 0000 0000 0000 1234 5678 99',
    bankDescCode: 'NX-8821',
    aviatorCrashProb: 0.3, 
    aviatorSpeed: 0.1, // Varsayılan Hız
    minesWinChance: 0.95,
    cupShuffleSpeed: 400,
    cupShuffleCount: 10,
    referralBonus: 500 // Referans Kazancı
};

// --- PAKETLER ---
let packages = {
    deposit: [
        { id: 1, name: 'Başlangıç', chips: 1000, price: 50 },
        { id: 2, name: 'Pro', chips: 5000, price: 200 },
        { id: 3, name: 'Elite', chips: 15000, price: 500 },
        { id: 4, name: 'VIP', chips: 50000, price: 1500 }
    ],
    withdraw: [
        { id: 1, name: '100 TL', chips: 2200, price: 100 },
        { id: 2, name: '500 TL', chips: 11000, price: 500 },
        { id: 3, name: '1000 TL', chips: 22000, price: 1000 },
        { id: 4, name: '5000 TL', chips: 110000, price: 5000 }
    ]
};

const getUser = (u) => users.find(user => user.username === u);

// --- AUTH & USER ---
app.post('/api/auth/login', (req, res) => {
    const user = getUser(req.body.username);
    if (user && user.password === req.body.password) res.json({ success: true, user });
    else res.json({ error: 'Hatalı kullanıcı adı veya şifre.' });
});

app.post('/api/auth/register', (req, res) => {
    const { username, password, phone, refCode } = req.body;
    if (getUser(username)) return res.json({ error: 'Bu kullanıcı adı zaten alınmış.' });

    const myRefCode = 'REF' + Math.floor(1000 + Math.random() * 9000);
    const newUser = {
        id: Date.now(), username, password, phone,
        refCode: myRefCode, chips: 1000, level: 1, isAdmin: false, history: [],
        tutorials: { welcome: false, aviator: false, mines: false, cup: false },
        referrals: [], usedCodes: []
    };

    // Referans Kontrolü
    if (refCode) {
        const referrer = users.find(u => u.refCode === refCode);
        if (referrer) {
            const bonus = parseInt(globalSettings.referralBonus);
            referrer.chips += bonus;
            referrer.referrals.push({ username: newUser.username, date: new Date() });
            referrer.history.unshift({ id: Date.now(), type: 'REFERRAL', amount: `+${bonus}`, status: 'APPROVED', date: new Date() });
        }
    }
    users.push(newUser);
    res.json({ success: true, user: newUser });
});

app.post('/api/user/refresh', (req, res) => {
    const user = getUser(req.body.username);
    if(user) res.json({ success: true, user, packages, settings: globalSettings });
});

// --- KUPON (REDEEM) ---
app.post('/api/user/redeem', (req, res) => {
    const { username, code } = req.body;
    const user = getUser(username);
    const promo = redeemCodes.find(c => c.code === code);

    if (!promo) return res.json({ error: 'Geçersiz kod.' });
    if (new Date() > new Date(promo.expiresAt)) return res.json({ error: 'Kodun süresi dolmuş.' });
    if (user.usedCodes.includes(code)) return res.json({ error: 'Bu kodu zaten kullandınız.' });

    user.chips += parseInt(promo.amount);
    user.usedCodes.push(code);
    user.history.unshift({ id: Date.now(), type: 'PROMO', amount: `+${promo.amount}`, status: 'APPROVED', date: new Date() });

    res.json({ success: true, amount: promo.amount });
});

// --- OYUN API ---
app.post('/api/game/aviator', (req, res) => {
    const { username, bet } = req.body;
    const user = getUser(username);
    if(user.chips < bet) return res.json({ error: 'Yetersiz Bakiye' });
    user.chips -= parseInt(bet);
    
    let crash;
    // Admin ayarına göre crash belirle
    if(Math.random() < globalSettings.aviatorCrashProb) crash = 1.00 + Math.random() * 0.2; 
    else crash = 1.00 + Math.pow(Math.random() * 5, 2);
    
    if(crash < 1.00) crash = 1.00; 
    if(crash > 100) crash = 100;

    res.json({ success: true, crash: parseFloat(crash.toFixed(2)), newBalance: user.chips });
});

app.post('/api/user/tutorial-complete', (req, res) => {
    const user = getUser(req.body.username);
    if(user) { user.tutorials[req.body.type] = true; res.json({ success: true }); }
});

// --- FİNANS & ADMIN ---
app.post('/api/wallet/transact', (req, res) => {
    const { username, type, amount, price, details } = req.body;
    const user = getUser(username);
    if(type === 'WITHDRAW') {
        if(user.chips < amount) return res.json({ error: 'Bakiye Yetersiz' });
        user.chips -= amount;
    }
    const tx = { id: Date.now(), username, type, amount, price, details, date: new Date(), status: 'PENDING' };
    transactions.unshift(tx);
    user.history.unshift({ id: tx.id, type, amount: price + ' TL', status: 'PENDING', date: new Date() });
    res.json({ success: true, msg: 'İşlem Başarılı' });
});

app.get('/api/admin/data', (req, res) => res.json({ users, transactions, settings: globalSettings, packages, redeemCodes }));

app.post('/api/admin/action', (req, res) => {
    const tx = transactions.find(t => t.id === req.body.id); 
    if(tx) { 
        tx.status = req.body.action; 
        const u = getUser(tx.username);
        const h = u.history.find(x => x.id === req.body.id); if(h) h.status = req.body.action;
        if(req.body.action === 'APPROVED' && tx.type === 'DEPOSIT') u.chips += parseInt(tx.amount);
        if(req.body.action === 'REJECTED' && tx.type === 'WITHDRAW') u.chips += parseInt(tx.amount);
    }
    res.json({ success: true });
});

app.post('/api/admin/create-code', (req, res) => {
    const { code, amount, days } = req.body;
    const expiresAt = new Date(); expiresAt.setDate(expiresAt.getDate() + parseInt(days));
    redeemCodes.push({ id: Date.now(), code, amount: parseInt(amount), expiresAt });
    res.json({ success: true });
});

app.post('/api/admin/update-all', (req, res) => {
    if(req.body.newSettings) globalSettings = req.body.newSettings;
    if(req.body.newPackages) packages = req.body.newPackages;
    res.json({ success: true });
});

app.listen(PORT, () => console.log(`Server: http://localhost:${PORT}`));