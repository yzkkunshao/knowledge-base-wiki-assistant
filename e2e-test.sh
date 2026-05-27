#!/bin/bash
# E2E test: 验证 WebSocket 发消息全流程

BASE="http://localhost:3000"
WS_URL="ws://localhost:3000/ws"
PASS=0
FAIL=0

ok() { echo "  ✅ $1"; ((PASS++)); }
fail() { echo "  ❌ $1"; ((FAIL++)); }

echo "=== E2E Test: Knowledge-Base-QA ==="

# 1. REST API: 文件列表
echo "[1] GET /api/files"
FILES=$(curl -sf "$BASE/api/files")
COUNT=$(echo "$FILES" | python3 -c "import sys,json; print(len(json.load(sys.stdin)))" 2>/dev/null)
if [ "$COUNT" -gt 0 ] 2>/dev/null; then ok "文件列表返回 $COUNT 个文件"; else fail "文件列表为空或请求失败"; fi

# 2. REST API: 项目信息
echo "[2] GET /api/project"
PROJECT=$(curl -sf "$BASE/api/project")
PNAME=$(echo "$PROJECT" | python3 -c "import sys,json; print(json.load(sys.stdin)['name'])" 2>/dev/null)
if [ -n "$PNAME" ]; then ok "项目名称: $PNAME"; else fail "项目信息获取失败"; fi

# 3. REST API: 反馈列表
echo "[3] GET /api/feedbacks"
HTTP_CODE=$(curl -sf -o /dev/null -w "%{http_code}" "$BASE/api/feedbacks")
if [ "$HTTP_CODE" = "200" ]; then ok "反馈列表 HTTP 200"; else fail "反馈列表 HTTP $HTTP_CODE"; fi

# 4. REST API: 文件内容（含中文路径）
echo "[4] GET /api/files/:path (中文文件名)"
FIRST_FILE=$(echo "$FILES" | python3 -c "import sys,json; files=json.load(sys.stdin); print(files[0])" 2>/dev/null)
if [ -n "$FIRST_FILE" ]; then
  ENCODED=$(echo "$FIRST_FILE" | python3 -c "import sys,urllib.parse; print('/'.join(urllib.parse.quote(s) for s in sys.stdin.read().strip().split('/')))")
  CONTENT=$(curl -sf "$BASE/api/files/$ENCODED" | head -c 100)
  if [ -n "$CONTENT" ]; then ok "文件内容读取成功: ${FIRST_FILE:0:20}..."; else fail "文件内容为空"; fi
else
  fail "无文件可测试"
fi

# 5. REST API: 含斜杠路径
echo "[5] GET /api/files/:path (嵌套路径)"
NESTED=$(echo "$FILES" | python3 -c "import sys,json; files=json.load(sys.stdin); nested=[f for f in files if '/' in f]; print(nested[0] if nested else '')" 2>/dev/null)
if [ -n "$NESTED" ]; then
  ENCODED=$(echo "$NESTED" | python3 -c "import sys,urllib.parse; print('/'.join(urllib.parse.quote(s) for s in sys.stdin.read().strip().split('/')))")
  CONTENT=$(curl -sf "$BASE/api/files/$ENCODED" | head -c 50)
  if [ -n "$CONTENT" ]; then ok "嵌套路径读取成功: $NESTED"; else fail "嵌套路径读取失败"; fi
else
  echo "  ⏭️  无嵌套路径文件，跳过"
fi

# 6. WebSocket 连接 + 发消息
echo "[6] WebSocket 连接 + 发消息全流程"
WS_RESULT=$(python3 -c "
import asyncio, json, sys

async def test_ws():
    try:
        import websockets
    except ImportError:
        print('SKIP:websockets not installed')
        return

    try:
        async with websockets.connect('$WS_URL', open_timeout=5) as ws:
            # 等待 codebase_list
            msg = await asyncio.wait_for(ws.recv(), timeout=5)
            data = json.loads(msg)
            if data.get('type') != 'codebase_list':
                print('FAIL:expected codebase_list, got ' + data.get('type','?'))
                return

            # 发送 chat 消息
            await ws.send(json.dumps({
                'type': 'chat',
                'content': '你好，这是一个测试消息'
            }))

            # 收集响应（最多等 15 秒）
            got_user_msg = False
            got_assistant_msg = False
            timeout = 15
            while timeout > 0:
                try:
                    resp = await asyncio.wait_for(ws.recv(), timeout=3)
                    rdata = json.loads(resp)
                    rtype = rdata.get('type','')
                    if rtype == 'user_message':
                        got_user_msg = True
                    elif rtype == 'assistant_message':
                        got_assistant_msg = True
                    elif rtype == 'result':
                        break
                    elif rtype == 'error':
                        print('FAIL:server error: ' + rdata.get('error',''))
                        return
                except asyncio.TimeoutError:
                    timeout -= 3
                    continue

            parts = []
            if got_user_msg: parts.append('user_msg')
            if got_assistant_msg: parts.append('assistant_msg')
            if parts:
                print('OK:' + ','.join(parts))
            else:
                print('FAIL:no messages received')

    except Exception as e:
        print('FAIL:' + str(e))

asyncio.run(test_ws())
" 2>&1)

if echo "$WS_RESULT" | grep -q "^OK:"; then
  ok "WebSocket 全流程: $(echo "$WS_RESULT" | sed 's/OK://')"
elif echo "$WS_RESULT" | grep -q "^SKIP:"; then
  echo "  ⏭️  websockets 库未安装，跳过 WS 测试"
else
  fail "WebSocket 测试: $WS_RESULT"
fi

# 7. 路径越界防护
echo "[7] 路径越界防护"
TRAVERSAL=$(curl -sf "$BASE/api/files/../../../etc/passwd" 2>/dev/null || echo "BLOCKED")
if echo "$TRAVERSAL" | grep -q "root:"; then fail "路径越界未防护!"; else ok "路径越界已防护"; fi

# 8. 前端页面
echo "[8] GET / (前端页面)"
HTML_CODE=$(curl -sf -o /dev/null -w "%{http_code}" "$BASE/")
if [ "$HTML_CODE" = "200" ]; then ok "前端页面 HTTP 200"; else fail "前端页面 HTTP $HTML_CODE"; fi

# 结果
echo ""
echo "=== Results: $PASS passed, $FAIL failed ==="
if [ "$FAIL" -gt 0 ]; then exit 1; fi
