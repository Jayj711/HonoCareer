import { useEffect, useState } from 'react'
import { request, refreshTokens, tokenStore } from '../lib/api'
import { errText } from '../lib/util'
import type { LoginVO, UserMeVO } from '../types'
import { Badge, Btn, Card, Field, Input, Json, Kv, Select, Spinner, toast } from '../ui'

export function AccountPage({ onAuthChange }: { onAuthChange: () => void }) {
  const authed = Boolean(tokenStore.getAccess())

  return (
    <div className="mx-auto grid max-w-5xl gap-4 p-6 lg:grid-cols-2">
      <LoginCard onAuthChange={onAuthChange} />
      <RegisterCard onAuthChange={onAuthChange} />
      {authed ? <MeCard onAuthChange={onAuthChange} /> : null}
      <TokenCard />
    </div>
  )
}

function LoginCard({ onAuthChange }: { onAuthChange: () => void }) {
  const [account, setAccount] = useState('')
  const [password, setPassword] = useState('')
  const [clientType, setClientType] = useState<'harmonyos' | 'android' | 'ios'>('harmonyos')
  const [loading, setLoading] = useState(false)

  async function login() {
    setLoading(true)
    try {
      const vo = await request<LoginVO>({
        method: 'POST',
        path: '/api/v1/auth/login',
        body: { account, password, clientType },
        skipAuth: true,
      })
      tokenStore.set(vo.accessToken, vo.refreshToken)
      toast('ok', `登录成功：${vo.user.nickname ?? vo.user.userId}`)
      onAuthChange()
    } catch (e) {
      toast('err', errText(e))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card title="登录 POST /auth/login" desc="clientType：harmonyos / android / ios">
      <div className="grid gap-3">
        <Field label="账号">
          <Input value={account} onChange={(e) => setAccount(e.target.value)} placeholder="手机号 / 邮箱 / 用户名" />
        </Field>
        <Field label="密码">
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void login()}
          />
        </Field>
        <Field label="clientType">
          <Select value={clientType} onChange={(e) => setClientType(e.target.value as typeof clientType)}>
            <option value="harmonyos">harmonyos</option>
            <option value="android">android</option>
            <option value="ios">ios</option>
          </Select>
        </Field>
        <Btn onClick={() => void login()} disabled={loading || !account || !password}>
          {loading ? <Spinner /> : null} 登录
        </Btn>
      </div>
    </Card>
  )
}

function RegisterCard({ onAuthChange }: { onAuthChange: () => void }) {
  const [account, setAccount] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)

  async function register() {
    setLoading(true)
    try {
      const vo = await request<{ userId: string }>({
        method: 'POST',
        path: '/api/v1/auth/register',
        body: { account, password },
        skipAuth: true,
      })
      toast('ok', `注册成功 userId=${vo.userId}，正在自动登录`)
      const login = await request<LoginVO>({
        method: 'POST',
        path: '/api/v1/auth/login',
        body: { account, password, clientType: 'harmonyos' },
        skipAuth: true,
      })
      tokenStore.set(login.accessToken, login.refreshToken)
      onAuthChange()
    } catch (e) {
      toast('err', errText(e))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card title="注册 POST /auth/register" desc="注册后自动登录">
      <div className="grid gap-3">
        <Field label="账号">
          <Input value={account} onChange={(e) => setAccount(e.target.value)} />
        </Field>
        <Field label="密码">
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Btn variant="soft" onClick={() => void register()} disabled={loading || !account || !password}>
          {loading ? <Spinner /> : null} 注册并登录
        </Btn>
      </div>
    </Card>
  )
}

function MeCard({ onAuthChange }: { onAuthChange: () => void }) {
  const [me, setMe] = useState<UserMeVO | null>(null)
  const [nickname, setNickname] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [logouting, setLogouting] = useState(false)

  async function load() {
    try {
      const vo = await request<UserMeVO>({ path: '/api/v1/users/me' })
      setMe(vo)
      setNickname(vo.nickname ?? '')
      setAvatarUrl(vo.avatarUrl ?? '')
    } catch (e) {
      toast('err', errText(e))
    }
  }

  useEffect(() => {
    void load()
  }, [])

  async function save() {
    try {
      await request({ method: 'PATCH', path: '/api/v1/users/me', body: { nickname, avatarUrl } })
      toast('ok', '已保存')
      void load()
    } catch (e) {
      toast('err', errText(e))
    }
  }

  async function logout() {
    setLogouting(true)
    try {
      await request({ method: 'POST', path: '/api/v1/auth/logout' })
      toast('ok', '已登出（refreshToken 已全部吊销）')
    } catch (e) {
      toast('err', errText(e))
    } finally {
      tokenStore.clear()
      setLogouting(false)
      onAuthChange()
    }
  }

  return (
    <Card
      title="当前用户 GET /users/me"
      actions={
        <>
          <Btn size="sm" variant="ghost" onClick={() => void load()}>
            刷新
          </Btn>
          <Btn size="sm" variant="danger" onClick={() => void logout()} disabled={logouting}>
            登出
          </Btn>
        </>
      }
    >
      {me ? (
        <div className="grid gap-3">
          <div>
            <Kv k="userId" v={me.userId} />
            <Kv k="昵称" v={me.nickname ?? '-'} />
            <Kv k="手机" v={me.phoneMasked ?? '-'} />
            <Kv k="邮箱" v={me.emailMasked ?? '-'} />
            <Kv k="创建时间" v={me.createdAt ?? '-'} />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="nickname">
              <Input value={nickname} onChange={(e) => setNickname(e.target.value)} />
            </Field>
            <Field label="avatarUrl">
              <Input value={avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} />
            </Field>
          </div>
          <Btn size="sm" variant="soft" className="justify-self-start" onClick={() => void save()}>
            PATCH 保存
          </Btn>
        </div>
      ) : (
        <p className="text-xs text-slate-500">加载中…</p>
      )}
    </Card>
  )
}

function TokenCard() {
  const [refreshing, setRefreshing] = useState(false)

  async function doRefresh() {
    setRefreshing(true)
    const ok = await refreshTokens()
    setRefreshing(false)
    toast(ok ? 'ok' : 'err', ok ? '刷新成功，令牌已轮换' : '刷新失败（refreshToken 无效或已吊销）')
  }

  const access = tokenStore.getAccess()
  const refresh = tokenStore.getRefresh()
  return (
    <Card
      title="令牌"
      desc="accessToken 过期后请求会自动刷新并重试一次；这里可手动触发"
      actions={
        <Btn size="sm" variant="soft" onClick={() => void doRefresh()} disabled={refreshing || !refresh}>
          {refreshing ? <Spinner /> : null} 刷新令牌
        </Btn>
      }
    >
      <div className="grid gap-2">
        <div className="flex items-center gap-2">
          <Badge tone={access ? 'green' : 'gray'}>{access ? '已登录' : '未登录'}</Badge>
          <Badge tone={refresh ? 'green' : 'gray'}>{refresh ? '有 refreshToken' : '无 refreshToken'}</Badge>
        </div>
        <Json value={{ accessToken: access, refreshToken: refresh }} />
      </div>
    </Card>
  )
}
