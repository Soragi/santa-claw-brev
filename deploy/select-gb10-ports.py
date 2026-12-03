#!/usr/bin/env python3
"""Choose distinct ports from small, role-specific ranges on the Spark."""
import errno
import socket
import sys
from contextlib import ExitStack


def available(preferred, alternatives, sockets):
    for port in (preferred, *alternatives):
        listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            listener.bind(('0.0.0.0', port))
            listener.listen()
        except OSError as error:
            listener.close()
            if error.errno != errno.EADDRINUSE:
                raise
            continue
        sockets.enter_context(listener)
        return port
    raise RuntimeError(f'No free alternative for port {preferred}.')


if __name__ == '__main__':
    mode = sys.argv[1]
    with ExitStack() as sockets:
        village = available(4310, range(4311, 4341), sockets)
        if mode == 'reuse':
            model = int(sys.argv[3])
        elif mode == 'existing-model':
            model = 8000
        else:
            model = available(8000, range(8010, 8040), sockets)
        gateway = int(sys.argv[2]) if mode == 'reuse' else available(8080, range(8990, 9020), sockets)
        dashboard = 18789 if mode == 'reuse' else available(18789, range(19000, 19030), sockets)
        ports = (village, model, gateway, dashboard)
        if any(not 1024 <= port <= 65535 for port in ports) or len(set(ports)) != len(ports):
            raise ValueError('The selected native ports overlap or are out of range.')
        print(*ports)
