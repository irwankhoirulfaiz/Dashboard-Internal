"""Helper bersama tes e2e: mock Firebase Auth + login. Dipakai bareng RTDB palsu (vite build --mode e2e)."""
import json, base64, time

def _b64(o): return base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')

def mock_auth(ctx, email):
    now = int(time.time())
    jwt = _b64({'alg': 'none', 'typ': 'JWT'}) + '.' + _b64({'iss': 'x', 'aud': 'x', 'auth_time': now, 'user_id': 'u1', 'sub': 'u1', 'iat': now, 'exp': now + 3600, 'email': email, 'firebase': {'identities': {}, 'sign_in_provider': 'password'}}) + '.sig'
    user = {'localId': 'u1', 'email': email, 'emailVerified': True, 'passwordHash': 'x', 'providerUserInfo': [], 'validSince': str(now), 'lastLoginAt': str(now * 1000), 'createdAt': str(now * 1000)}
    def fb(route):
        u = route.request.url
        if 'signInWithPassword' in u: route.fulfill(json={'idToken': jwt, 'refreshToken': 'r', 'expiresIn': '3600', 'localId': 'u1', 'email': email, 'registered': True})
        elif 'accounts:lookup' in u: route.fulfill(json={'users': [user]})
        elif 'securetoken' in u: route.fulfill(json={'id_token': jwt, 'refresh_token': 'r', 'expires_in': '3600', 'user_id': 'u1'})
        else: route.fulfill(json={})
    ctx.route('**/identitytoolkit.googleapis.com/**', fb)
    ctx.route('**/securetoken.googleapis.com/**', fb)
    ctx.route('**/legacy/**', lambda r: r.fulfill(body='<html><body>legacy stub</body></html>', content_type='text/html'))
    ctx.route('**fonts.g**', lambda r: r.abort())

def login(page, base, email, path='/'):
    page.goto(base + path)
    page.wait_for_url('**/login?redirect=*')
    page.fill('input[type=email]', email); page.fill('input[type=password]', 'rahasia123')
    page.click('button.login-btn')
    page.wait_for_selector('.welcome-greeting', timeout=8000)
    page.wait_for_selector('.welcome-greeting', state='detached', timeout=15000)
