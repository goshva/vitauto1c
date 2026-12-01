#!/bin/bash
set -e

push_with_retry() {
    local attempts=3 delay=10
    for i in $(seq 1 $attempts); do
        if git push; then
            return 0
        fi
        echo "⚠️  push попытка $i/$attempts не удалась, повтор через ${delay}s" >&2
        sleep "$delay"
    done
    return 1
}

# Коммит только если есть что коммитить
if [ -n "$(git status --porcelain)" ]; then
    COMMIT_MSG="Automated commit: $(date '+%Y-%m-%d %H:%M:%S')"
    git add .
    git commit -m "$COMMIT_MSG"
fi

# Пуш (дошлёт всё, что накопилось, если прошлый раз упало)
push_with_retry

git log -1 --stat
exit 0