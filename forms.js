// Sends the website's contact and careers forms, with protection against robots.
// Nothing is asked of real visitors. Robots are put off by:
//   1. a hidden field that people never see but robots fill in,
//   2. a minimum time on the form,
//   3. simple checks on the text (see leadOk in the database rules, which repeats them),
//   4. a small calculation the visitor's device does in the background while they type. The database
//      rules check the answer and accept each one only once, so messages can't be fired in bulk.
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-app.js";
import { getFirestore, doc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";

const db = getFirestore(initializeApp({
    apiKey: "AIzaSyCkND2Ip7G09rELaU-S9c0LXk1ffrFSc4g",
    authDomain: "sungroup-crm.firebaseapp.com",
    projectId: "sungroup-crm",
    storageBucket: "sungroup-crm.firebasestorage.app",
    messagingSenderId: "982155471354",
    appId: "1:982155471354:web:c4b61192d247c9739edc43"
}));

// Find a text whose SHA-256 starts with 0000 (about 65,000 tries, a second or a few).
async function solve() {
    const enc = new TextEncoder(), start = Date.now() + ':' + [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('') + ':';
    for (let n = 0; ; n += 400) {
        const sums = await Promise.all(Array.from({ length: 400 }, (_, i) => crypto.subtle.digest('SHA-256', enc.encode(start + (n + i)))));
        for (let i = 0; i < 400; i++) {
            const b = new Uint8Array(sums[i]);
            if (b[0] === 0 && b[1] === 0) return { text: start + (n + i), id: [...b].map(x => x.toString(16).padStart(2, '0')).join('') };
        }
        await new Promise(r => setTimeout(r)); // keep typing smooth
    }
}

export function setupForm({ form, done, read }) {
    form = document.getElementById(form);
    const btn = form.querySelector('[type=submit]'), err = form.querySelector('.form-error'), label = btn.innerHTML, opened = Date.now();
    const trap = document.createElement('div');
    trap.setAttribute('aria-hidden', 'true');
    trap.style.cssText = 'position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden';
    trap.innerHTML = '<label>Leave this empty <input type="text" name="website_url2" tabindex="-1" autocomplete="off"></label>';
    form.appendChild(trap);

    let proof = null;
    const prepare = () => proof || (proof = solve());
    form.addEventListener('focusin', prepare, { once: true });

    const message = form.querySelector('textarea');
    if (message) message.addEventListener('input', () => message.setCustomValidity(''));

    form.onsubmit = async e => {
        e.preventDefault();
        if (btn.disabled) return;
        if (message && !message.value.trim().includes(' ')) {
            message.setCustomValidity('Please write a few words about what you need.');
            message.reportValidity();
            return;
        }
        btn.disabled = true; btn.innerHTML = 'Sending… <i class="fas fa-spinner fa-spin"></i>'; err.style.display = 'none';
        try {
            if (trap.querySelector('input').value) throw new Error('hidden field was filled in');
            const p = await prepare(), wait = 4000 - (Date.now() - opened);
            if (wait > 0) await new Promise(r => setTimeout(r, wait));
            const data = read(id => document.getElementById(id).value.trim());
            await setDoc(doc(db, 'leads', p.id), { ...data, proof: p.text, date: new Date().toLocaleDateString('en-SG'), timestamp: new Date().toISOString(), createdAt: serverTimestamp() });
            form.style.display = 'none';
            document.getElementById(done).style.display = 'block';
        } catch (error) {
            console.error('Submission error: ', error);
            proof = null; // each answer works once, so get a new one for the next try
            err.style.display = 'block'; btn.disabled = false; btn.innerHTML = label;
        }
    };
}
