#!/usr/bin/env python3
"""E2E test: 验证 AI 助手聊天全流程——用户消息显示、AI 回复流式展示、session 管理"""
import asyncio
import json
import sys

try:
    import websockets
except ImportError:
    print("FAIL: websockets not installed"); sys.exit(1)

WS_URL = "ws://localhost:3000/ws"
PASS = 0
FAIL = 0

def ok(msg): global PASS; PASS += 1; print(f"  ✅ {msg}")
def fail(msg): global FAIL; FAIL += 1; print(f"  ❌ {msg}")

async def test_chat_flow():
    print("=== E2E: Chat Flow Test ===\n")

    async with websockets.connect(WS_URL, open_timeout=5) as ws:
        # Step 1: 等待 codebase_list
        print("[1] 等待 WebSocket 初始消息")
        msg_raw = await asyncio.wait_for(ws.recv(), timeout=5)
        msg = json.loads(msg_raw)
        if msg.get('type') == 'codebase_list':
            ok(f"收到 codebase_list ({len(msg.get('codebases', []))} 个)")
        else:
            fail(f"期望 codebase_list，收到 {msg.get('type')}")

        # Step 2: 发送第一条聊天消息
        print("\n[2] 发送第一条消息（无 sessionId）")
        await ws.send(json.dumps({
            'type': 'chat',
            'content': '你好'
        }))

        # Step 3: 收集所有响应消息
        print("[3] 收集服务器响应")
        messages = []
        timeout = 30
        while timeout > 0:
            try:
                resp_raw = await asyncio.wait_for(ws.recv(), timeout=5)
                resp = json.loads(resp_raw)
                rtype = resp.get('type', '')
                messages.append(resp)

                # 实时展示
                if rtype == 'session_info':
                    print(f"  ← session_info: sessionId={resp.get('sessionId', '')}")
                elif rtype == 'user_message':
                    print(f"  ← user_message: {resp.get('content', '')[:50]}")
                elif rtype == 'assistant_message':
                    content = resp.get('content', '')
                    print(f"  ← assistant_message: {content[:80]}{'...' if len(content)>80 else ''}")
                elif rtype == 'result':
                    print(f"  ← result: success={resp.get('success')}")
                elif rtype == 'error':
                    print(f"  ← error: {resp.get('error', '')}")
                elif rtype == 'tool_use':
                    print(f"  ← tool_use: {resp.get('toolName', '')}")
                elif rtype == 'tool_result':
                    print(f"  ← tool_result")
                elif rtype == 'system':
                    print(f"  ← system: {resp.get('subtype', '')}")
                else:
                    print(f"  ← {rtype}")

                if rtype == 'result':
                    break
                if rtype == 'error':
                    break
            except asyncio.TimeoutError:
                timeout -= 5
                print("  ... waiting ...")
                continue

        # Step 4: 验证消息序列
        print("\n[4] 验证消息序列")
        types = [m.get('type') for m in messages]

        # 4a: session_info
        if 'session_info' in types:
            ok("session_info 已接收（sessionId 已分配）")
        else:
            fail("未收到 session_info")

        # 4b: user_message — 关键检查！
        if 'user_message' in types:
            user_msgs = [m for m in messages if m.get('type') == 'user_message']
            ok(f"user_message 已接收: \"{user_msgs[0].get('content', '')[:30]}\"")
        else:
            fail("❗ 未收到 user_message — 用户消息不会显示在聊天面板！")

        # 4c: assistant_message
        assistant_msgs = [m for m in messages if m.get('type') == 'assistant_message']
        if assistant_msgs:
            total_content = ''.join(m.get('content', '') for m in assistant_msgs)
            ok(f"assistant_message 共 {len(assistant_msgs)} 条，总内容长度: {len(total_content)}")
        else:
            fail("未收到 assistant_message — AI 回复不会显示！")

        # 4d: result
        if 'result' in types:
            result_msg = next(m for m in messages if m.get('type') == 'result')
            ok(f"result: success={result_msg.get('success')}")
        else:
            fail("未收到 result")

        # 4e: error check
        error_msgs = [m for m in messages if m.get('type') == 'error']
        if error_msgs:
            for e in error_msgs:
                fail(f"服务器错误: {e.get('error', '')}")
        else:
            ok("无服务器错误")

        # Step 5: 验证 session 持续性（发送第二条消息，带 sessionId）
        session_info = next((m for m in messages if m.get('type') == 'session_info'), None)
        if session_info:
            print("\n[5] 发送第二条消息（带 sessionId，测试 session 持续性）")
            sid = session_info.get('sessionId')
            await ws.send(json.dumps({
                'type': 'chat',
                'content': '谢谢',
                'sessionId': sid
            }))

            second_messages = []
            timeout2 = 20
            while timeout2 > 0:
                try:
                    resp_raw = await asyncio.wait_for(ws.recv(), timeout=5)
                    resp = json.loads(resp_raw)
                    rtype = resp.get('type', '')
                    second_messages.append(resp)
                    if rtype == 'result' or rtype == 'error':
                        break
                except asyncio.TimeoutError:
                    timeout2 -= 5
                    continue

            second_types = [m.get('type') for m in second_messages]
            if 'user_message' in second_types:
                ok("第二轮: user_message 已接收")
            else:
                fail("第二轮: 未收到 user_message")

            if any(t == 'assistant_message' for t in second_types):
                ok("第二轮: assistant_message 已接收")
            else:
                fail("第二轮: 未收到 assistant_message")

            if 'result' in second_types:
                ok("第二轮: result 已接收")
            else:
                fail("第二轮: 未收到 result")

            second_errors = [m for m in second_messages if m.get('type') == 'error']
            if second_errors:
                for e in second_errors:
                    fail(f"第二轮错误: {e.get('error', '')}")
            else:
                ok("第二轮: 无服务器错误")

asyncio.run(test_chat_flow())
print(f"\n=== Results: {PASS} passed, {FAIL} failed ===")
sys.exit(1 if FAIL > 0 else 0)
