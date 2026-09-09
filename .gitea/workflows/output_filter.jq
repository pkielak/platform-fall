if .type == "message_update" then
  if .assistantMessageEvent.type == "text_delta" then .assistantMessageEvent.delta
  elif .assistantMessageEvent.type == "thinking_start" then "\n  \u2514 thinking\n"
  elif .assistantMessageEvent.type == "toolcall_start" then "\n  \u2514 \(.assistantMessageEvent.toolName)\n"
  else empty
  end
elif .type == "tool_execution_end" and .isError then "\n  \u2717 \(.toolName) failed\n"
else empty
end
