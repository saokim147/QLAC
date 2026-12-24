#!/bin/bash
# Prints the demo's address and logins. The output contains passwords.
source "$(dirname "$0")/common.sh"
need aws
load_account

host=$(read_param /qlac/app/APP_HOST)
[ -n "$host" ] || die "The server has not been created yet."
cat << INFO
Address:     https://$host
Admin:       admin / $(read_param /qlac/app/DEFAULT_ADMIN_PASSWORD)   (you choose a new password at first sign-in)
Demo users:  kt.tsc, qldl.angiang, qldl.binhduong, qldl.vungtau, pkt01.angiang, pkt02.binhduong, ktv.nguyenvana
             all with password $(read_param /qlac/app/DEMO_USER_PASSWORD)
INFO
