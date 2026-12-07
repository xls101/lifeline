#!/usr/bin/env python3
"""向后兼容入口：直接委托至 Lifeline MCP v3.0 (lifeline_mcp_server)。"""

from lifeline_mcp_server import main


if __name__ == "__main__":
    raise SystemExit(main())
