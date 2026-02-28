const API_URL = "http://localhost:5000/api";
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const ui = {
    key: document.getElementById("key"),
    upload: document.getElementById("upload"),
    encrypt: document.getElementById("encryptBtn"),
    find: document.getElementById("findBtn"),
    duration: document.getElementById("duration"),
    unit: document.getElementById("unit"),
    box: document.getElementById("uploadContainer"),
    back: document.getElementById("backBtn")
};

let imgData = null;

function xhash(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) { hash = (hash << 5) - hash + str.charCodeAt(i); hash |= 0; }
    return Math.abs(hash);
}

function mulberry32(a) {
    return function() {
        let t = a += 0x6D2B79F5;
        t = Math.imul(t ^ t >>> 15, t | 1);
        t ^= t + Math.imul(t ^ t >>> 7, t | 61);
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    }
}

async function processTensor(mode) {
    const seed = xhash(ui.key.value);
    const generator = mulberry32(seed);
    const colorGen = mulberry32(seed); // SEPARATE Generator for Color XOR
    
    let data = imgData.data;
    const totalPixels = data.length / 4;
    let indices = Array.from({length: totalPixels}, (_, i) => i);
    
    // Create the Shuffle Map
    for (let i = indices.length - 1; i > 0; i--) {
        const j = Math.floor(generator() * (i + 1));
        [indices[i], indices[j]] = [indices[j], indices[i]];
    }

    let newData = new Uint8ClampedArray(data.length);
    for (let i = 0; i < totalPixels; i++) {
        // Logical Reverse: If decrypting, target the original 'i' from the shuffled 'indices[i]'
        const targetIdx = mode === "Encrypt" ? indices[i] : i;
        const sourceIdx = mode === "Encrypt" ? i : indices[i];
        
        // Generate XOR values in the EXACT same sequence for both modes
        const rX = Math.floor(colorGen() * 256);
        const gX = Math.floor(colorGen() * 256);
        const bX = Math.floor(colorGen() * 256);

        newData[targetIdx * 4]     = data[sourceIdx * 4] ^ rX;
        newData[targetIdx * 4 + 1] = data[sourceIdx * 4 + 1] ^ gX;
        newData[targetIdx * 4 + 2] = data[sourceIdx * 4 + 2] ^ bX;
        newData[targetIdx * 4 + 3] = 255;
    }
    const finalImgData = new ImageData(newData, canvas.width, canvas.height);
    ctx.putImageData(finalImgData, 0, 0);
    imgData = finalImgData;
    canvas.classList.add("show");
}

async function encryptAndUpload() {
    if (!imgData || !ui.key.value) return alert("⚠️ Please provide an image and key.");
    ui.encrypt.innerText = "⏳ Processing...";

    await processTensor("Encrypt");
    const response = await fetch(`${API_URL}/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
            keyHash: xhash(ui.key.value).toString(), 
            imageData: canvas.toDataURL("image/png"), // FIX: Using PNG for Lossless Quality
            duration: ui.duration.value,
            unit: ui.unit.value
        })
    });

    if (response.ok) {
        alert(await response.text());
        resetUI();
    }
}

async function retrieveAndDecrypt() {
    if (!ui.key.value) return alert("🔍 Enter Secret Key.");
    try {
        const res = await fetch(`${API_URL}/retrieve/${xhash(ui.key.value)}`);
        if (res.status === 403) {
            const err = await res.json();
            return alert(`🚨 ${err.error}`);
        }
        if (!res.ok) throw new Error();

        const result = await res.json();
        const img = new Image();
        img.onload = async () => {
            // FIX: Lock dimensions before reading pixels
            canvas.width = img.width; 
            canvas.height = img.height;
            ctx.drawImage(img, 0, 0);
            imgData = ctx.getImageData(0, 0, img.width, img.height);
            
            await processTensor("Decrypt");
            
            ui.key.style.display = "none";
            ui.box.style.display = "none";
            ui.encrypt.style.display = "none";
            ui.find.style.display = "none";
            ui.back.style.display = "inline-block";
        };
        img.src = result.imageData;
    } catch (err) { alert("❌ Key incorrect or Vault expired."); }
}

function resetUI() {
    ui.box.style.display = "block";
    ui.key.style.display = "block";
    ui.encrypt.style.display = "inline-block";
    ui.find.style.display = "inline-block";
    ui.back.style.display = "none";
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.classList.remove("show");
    ui.key.value = "";
    imgData = null;
    ui.encrypt.innerText = "Secure & Save";
}

ui.upload.addEventListener("change", (e) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
            canvas.width = img.width; canvas.height = img.height;
            ctx.drawImage(img, 0, 0);
            imgData = ctx.getImageData(0, 0, img.width, img.height);
            canvas.classList.add("show");
        };
        img.src = ev.target.result;
    };
    reader.readAsDataURL(e.target.files[0]);
});