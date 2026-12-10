#!/usr/bin/env bash

enter_gb10_install_session(){
 [[ -n "${SSH_TTY:-}" && -z "${TMUX:-}" && -t 0 && -t 1 ]] || return 0
 if ! command -v tmux >/dev/null; then
  echo 'Install tmux so Santa Claw setup can keep running if SSH disconnects?'
  if [ "$SANTA_ACCEPT" != 1 ]; then
   local reply
   read -r -p 'Continue? [y/N] ' reply
   [[ "$reply" = [yY] || "$reply" = yes ]] || fail 'Cancelled. Install in a terminal on the Spark or run setup again to install tmux.'
  fi
  host_sudo apt-get update
  host_sudo apt-get install -y --no-install-recommends tmux
 fi
 echo 'Running setup in tmux. If SSH drops, reconnect and rerun bash install.sh to reattach.'
 exec tmux new-session -A -s santa-gb10-setup -c "$SANTA_CHECKOUT" /usr/bin/bash -c '
   bash "$@"
   result=$?
   if [ "$result" -ne 0 ]; then printf "\nSetup stopped (exit %s). Review the output above, then retry from this session.\n" "$result"; fi
   exec bash -i
 ' bash "$SANTA_CHECKOUT/install.sh" "$@"
}
