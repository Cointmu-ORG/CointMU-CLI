<a id="readme-top"></a>

<div align="center">

<img src="docs/assets/banner.svg" alt="CointMU CLI: scaffold, compile, test and deploy on CointMU from your terminal" width="100%">

<br>

[![npm version](https://img.shields.io/npm/v/cointmu-cli?style=for-the-badge&logo=npm&color=3b82f6&label=npm)](https://www.npmjs.com/package/cointmu-cli)
[![npm downloads](https://img.shields.io/npm/dm/cointmu-cli?style=for-the-badge&color=10b981&label=downloads)](https://www.npmjs.com/package/cointmu-cli)
[![CI](https://img.shields.io/github/actions/workflow/status/Cointmu-ORG/CointMU-CLI/ci.yml?branch=main&style=for-the-badge&logo=githubactions&logoColor=white&label=CI)](https://github.com/Cointmu-ORG/CointMU-CLI/actions/workflows/ci.yml)
[![Node](https://img.shields.io/node/v/cointmu-cli?style=for-the-badge&logo=nodedotjs&logoColor=white&color=339933)](#-installation)
[![License: MIT](https://img.shields.io/github/license/Cointmu-ORG/CointMU-CLI?style=for-the-badge&color=a78bfa)](LICENSE)

**The command-line toolkit for building on the CointMU blockchain.**<br>
Scaffold a project, compile Solidity, deploy, test on a local DevNet and manage wallets, all with `cmu`.

[**Docs**](https://coint-mu-docs.vercel.app/docs/cli/overview.html) ·
[Quick Start](#-quick-start) ·
[Commands](#-commands) ·
[Trust Model](#-trust-model) ·
[Contributing](CONTRIBUTING.md)

```bash
npm install -g cointmu-cli
```

</div>

---

## ✨ Features

<table>
  <tr>
    <td width="33%" valign="top">
      <h3>🧩 10 templates</h3>
      <code>cmu create</code> scaffolds a TypeScript or JavaScript project: blank, ERC-20, ERC-721, ERC-1155, DAO, marketplace, staking, airdrop, vault or Kyberion.
    </td>
    <td width="33%" valign="top">
      <h3>🚀 Compile &amp; deploy</h3>
      Compile with solc, run your <code>deploy/</code> scripts in order, and get a record per contract under <code>deployments/&lt;network&gt;/</code>.
    </td>
    <td width="33%" valign="top">
      <h3>🧪 Local DevNet</h3>
      <code>cmu node start</code> runs a local chain with pre-funded accounts, and <code>cmu test</code> runs your contract test suite against it.
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <h3>🔎 Console &amp; explorer</h3>
      A REPL with <code>provider</code>, <code>signer</code> and <code>getDeployed()</code>, plus block and contract lookups, without writing a script.
    </td>
    <td width="33%" valign="top">
      <h3>👛 Encrypted wallets</h3>
      Named wallets encrypted with AES-256-GCM, one global session with per-folder overrides, and checked coin transfers.
    </td>
    <td width="33%" valign="top">
      <h3>🌐 Global or project config</h3>
      Pick a network and wallet once with <code>cmu network use</code> and <code>cmu wallet use</code>, or give a project its own <code>cmu.config</code> and <code>.env</code>.
    </td>
  </tr>
</table>

## 🧱 Tech Stack

<div align="center">

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Solidity](https://img.shields.io/badge/Solidity_0.8-363636?style=for-the-badge&logo=solidity&logoColor=white)
![Hardhat](https://img.shields.io/badge/Hardhat_3-FFF100?style=for-the-badge&logo=hardhat&logoColor=black)
<br>
![ethers](https://img.shields.io/badge/ethers.js_6-2535A0?style=for-the-badge&logo=ethereum&logoColor=white)
![Commander](https://img.shields.io/badge/Commander-0f172a?style=for-the-badge)
![Inquirer](https://img.shields.io/badge/Inquirer-0f172a?style=for-the-badge)
![tsup](https://img.shields.io/badge/tsup-0f172a?style=for-the-badge)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)

</div>

## 📦 Installation

> [!NOTE]
> **Node.js:** 22.13 or newer.

Install the `cointmu-cli` package globally to get the `cmu` command everywhere:

```bash
npm install -g cointmu-cli
```

To update an existing install, run `cmu update` (see [Updating](#-updating)).

<details>
<summary><b>Local development setup</b>: build and link the CLI from source</summary>

<br>

If you are developing or contributing to the CLI itself, set it up locally:

1. Clone the repository and navigate into the directory: 📂

```bash
git clone https://github.com/Cointmu-ORG/CointMU-CLI.git
cd CointMU-CLI
```

2. Install dependencies: 📦

```bash
npm install
```

3. Build the TypeScript source code: 🔨

```bash
npm run build
```

4. Link the package globally for local testing: 🔗

```bash
npm install -g .
```

</details>

## ⚡ Quick Start

A standard workflow to get a new CointMU project up and running:

1. **Create a new development wallet**: 🔐

```bash
cmu wallet create --save deployer
```

_(You are asked for a password twice. The private key is encrypted into
`~/.cmu-wallets.json` and never printed; only the address and the mnemonic are
shown, once. The store does not keep the mnemonic, so write it down: it is the
only backup if you lose that file or the password. It also stays in your
terminal scrollback, so clear it if you ran this somewhere shared.)_

Plain `cmu wallet create` still prints the private key and mnemonic instead of
storing anything. See [Named Wallets](#-named-wallets) for juggling several keys.

2. **Scaffold a new CointMU project**: ✨

```bash
cmu create my-awesome-dapp
```

_(You will be interactively prompted to choose between TypeScript/JavaScript and select a template like blank, erc20, erc721, erc1155, dao, marketplace, staking, airdrop, vault, or kyberion, and whether the project uses the global networks in `~/.cmu-networks.json` (the default) or a `cmu.config` of its own. Pass `--local-config` to skip that question and write a `cmu.config`.)_

3. **Navigate into your new project directory**: 📂

```bash
cd my-awesome-dapp
```

4. **Make it the active wallet**: ⚙️

```bash
cmu wallet use deployer
```

_(This writes `~/.cmu-session`, so every project without its own `.cmu-session`
uses `deployer` - you do it once, not per project. `cmu deploy` then asks for
that wallet's password. `cmu wallet use <name> --local` gives just this folder a
different wallet. In CI, rename `.env.example` to `.env` and set `PRIVATE_KEY`
instead - it takes precedence over the wallet.)_

5. **Compile your smart contracts**: 🔨

```bash
cmu compile
```

6. **Deploy your contracts to the network**: 🚀

```bash
cmu deploy
```

_(This will automatically and sequentially execute the scripts in your `deploy/` folder, then print a summary of the contracts they deployed and record each one under `deployments/<network>/`. Without `-n` it deploys to the local devnet; in a project without `cmu.config`, `cmu deploy -n <name>` deploys to a network saved with `cmu network save`.)_

7. **Test the connection to your local node**: 📡

```bash
cmu node connect
```

8. **Poke at a deployed contract without writing a script**: 🛠️

```bash
cmu console
```

```text
cmu> await provider.getBlockNumber()
cmu> const token = await getDeployed("Token")
getDeployed: Token -> 0x5FbD... on 'local' (chain 1912), recorded 2026-10-13T08:00:00.000Z from deployments/local/Token.json
cmu> await token.totalSupply()
cmu> const other = getContract("Token", "0xANOTHER_ADDRESS")
cmu> .exit
```

_(The REPL preloads `provider`, `signer`, `ethers`, `getContract(name, address)` and `getDeployed(name)`. `name` is the contract name, the one `cmu compile` wrote to `artifacts/<Name>.json`.)_

- `getContract(name, address)` is synchronous and attaches the ABI to the address you give it; it never looks anything up.
- `getDeployed(name)` is always async (`await` it). It resolves the address from `deployments/<network>/<Name>.json` for the console's network, as recorded by `cmu deploy`. Before it hands back a contract, it checks the record against the chain:
  - the chain ID is the recorded one;
  - the address still holds code (a restarted devnet leaves none);
  - that code is the code that was recorded;
  - that code is what your local `artifacts/<Name>.json` compiles to, with immutables masked.

  A failed check is an error, never a silent fallback. Every successful resolve prints the address and the record it came from. Records in a cloned repository were written by someone else; the artifact check is what stops one from pointing your console at a different contract. Run `cmu compile` after cloning so that `artifacts/` is your own build. Contracts with linked libraries cannot be checked yet, so `getDeployed` refuses them.

Without an active wallet (`cmu wallet use <name>`) or a `PRIVATE_KEY`, `signer` is `undefined` and the console is read-only; `--no-signer` starts that way deliberately and skips the session password prompt. The network follows `defaultNetwork` in `cmu.config.ts` rather than `cmu network use`, exactly like `cmu deploy`.

9. **Look up a block or a contract without leaving the terminal**: 🔍

```bash
cmu explorer --block 1
cmu explorer --contract 0xYOUR_CONTRACT_ADDRESS
```

```text
--- Block 1 on 'local' ---
Hash         : 0x62165bb2c481efbbcabbca8701155c8297307e09e1328bf2360a2564b4316558
Parent       : 0xa87456ab91ba4a30f9436411cf25f4e4f9291c43ad020278d6c38d5fc3580cb2
Timestamp    : 2026-09-21T14:20:58.000Z (1790000458)
Transactions : 1
Gas used     : 54274 / 60000000 (0.09%)
Validator    : 0xC014BA5EC014ba5ec014Ba5EC014ba5Ec014bA5E

--- Address on 'local' ---
Address      : 0x47aD01814e2Bfeb6dEA1B0262723899188bD4F5E
Bytecode     : 1842 bytes
Balance      : 0.0 (0 wei)
Recorded as  : Token (deployments/local/Token.json, recorded 2026-09-21T14:20:58.000Z)
Record check : code matches the record
```

_(Exactly one of `--block` or `--contract` per run: they answer unrelated questions, and passing neither would otherwise do nothing at all. An address with no bytecode is reported as such and still exits `0` - "not a contract" is an answer, not a failure.)_

When a deployment record on the same network names the address, the explorer shows it under `Recorded as`. `Record check` compares the record's code hash with what is on-chain. A stale record is labelled, not refused: the explorer only reads.

The explorer is read-only: there is no signer, so it never asks for your session password even when `.cmu-session` is locked. Like `cmu console` and `cmu deploy`, the network follows `defaultNetwork` in `cmu.config.ts` unless `-n/--network` overrides it.

## 🧰 Commands

| Command                | What it does                                                |
| ---------------------- | ----------------------------------------------------------- |
| `cmu create [project]` | Scaffold a new project from a template                      |
| `cmu compile`          | Compile contracts into ABI and bytecode artifacts           |
| `cmu deploy`           | Run the `deploy/` scripts and record each deployed contract |
| `cmu test`             | Run the contract test suite on the local DevNet             |
| `cmu console`          | Open a REPL against the configured network                  |
| `cmu explorer`         | Look up a block or a contract over RPC                      |
| `cmu wallet <sub>`     | Create, save, use, list, delete and transfer from wallets   |
| `cmu network <sub>`    | Save, switch, list, delete and ping RPC networks            |
| `cmu node <sub>`       | Start a local DevNet or ping the configured RPC             |
| `cmu audit`            | Static security analysis of contracts and dependencies      |
| `cmu update`           | Update the CLI from the npm registry                        |
| `cmu version`          | Show CLI, runtime and dependency versions                   |

Run `cmu <command> -h` for the options of a single command.

<details>
<summary><b>Full <code>cmu --help</code> output</b></summary>

<br>

```text
Usage: cmu [options] [command]

Primary development toolkit for the CointMU blockchain
Tip: Run cmu <command> -h to see detailed options for a specific command.

Options:
  -h, --help                  display help for command

Commands:
  compile [options]           Compiles smart contracts into ABI and bytecode artifacts
  deploy [options]            Executes deployment scripts to broadcast contracts on-chain
                              (-n <name>: a cmu.config network; -g: the `cmu network use` one)
  console [options]           Opens an interactive REPL against the configured network
  explorer [options]          Queries block and contract information over RPC
  wallet                      Wallet management commands
    create [--save <name>]    Generates a new wallet; --save stores it encrypted under <name>
    balance                   Fetch and display the native token balance of the active wallet
    info                      Display the current active wallet session information
    save|add <name>           Save a private key as a named, encrypted wallet
                              (--session: save the active session's key instead)
    use <name>                Make a saved wallet the active session (~/.cmu-session, or
                              this folder's .cmu-session if it has one; --local: create one)
    list                      List saved wallets
    delete <name>             Delete a saved wallet
    transfer|tf <to> <amount> Send the network's native coin from the session wallet (-y skips the confirmation)
  create [options] [project]  Initializes a new CointMU workspace with pre-configured templates
  node [options]              Manages the local EVM node for development and testing
    connect                   Pings the configured RPC endpoint to test connectivity
    start                     Starts a local development network with pre-funded accounts
  audit [options]             Performs static security analysis on contracts and dependencies
  version [options]           Displays detailed CLI, runtime, and dependency versions
  test [options]              Executes the automated smart contract test suite
  network [options]           Manage active RPC networks locally
    save <url> -n <name>      Save a new network or update an existing one
                              (--symbol <SYMBOL>: coin symbol amounts are labelled with)
    use <name>                Switch the active network to the specified name (in the active session)
    list                      List all saved networks
    delete <name>             Delete a saved network
    info                      Display the active network configuration
    ping [name]               Ping a network to check connectivity and latency
  update [options]            Updates the CointMU CLI to the latest release from the npm registry
  help [command]              display help for command
```

</details>

> **Deprecated in 1.3.6:** `cmu network` used to take `--save`, `--use`, `--list`
> and `--delete` as flags. They still work and still do the same thing, but they
> now print a deprecation notice. Use the subcommands above instead —
> `cmu network save <url> --name <name>` in place of
> `cmu network --save <url> --name <name>`, and so on. `cmu network` on its own
> still lists the saved networks.

**Coin symbol.** Amounts (`wallet balance`, `wallet transfer`,
`explorer --contract`) are labelled with the network's symbol. Set it with
`cmu network save <url> --name <name> --symbol CMU` (1-11 letters or digits,
stored as typed); saving again without `--symbol` keeps it. A network saved
without one shows `ETH`, so networks files saved before symbols read as they did. A
new `~/.cmu-networks.json` labels `local` as `CMU`; to label an older `local`
the same way, run `cmu network save http://127.0.0.1:8585 --name local --symbol CMU`.
`cmu explorer` reads `networks.<name>.symbol` from `cmu.config` instead, and new
projects are scaffolded with `symbol: "CMU"`. The symbol is only a label: amounts
always have 18 decimals.

### Global networks and project config

Networks are global by default, the way the active wallet is: a network saved
with `cmu network save` can be used from any folder. A project can override
them with a `cmu.config.ts` or `cmu.config.js` of its own. `cmu deploy`,
`cmu console` and `cmu explorer` pick the network like this:

1. **The folder has a `cmu.config.ts` or `cmu.config.js`.** Only that file is
   read, exactly as in earlier releases: `-n <name>`, else `defaultNetwork`,
   else `local`. A network the config does not define is an error, even if
   `~/.cmu-networks.json` saves one with that name - the override is the whole
   file, not network by network.
2. **The folder has no config.** `-n <name>` is looked up in
   `~/.cmu-networks.json`. The error for a name that is not saved there names
   that file.
3. **No config and no `-n`.** The local devnet, as before. The network the
   session selected with `cmu network use` is not used here: deploying
   anywhere but the devnet always takes an explicit `-n` or `-g`.

`-g` (on `cmu deploy`, `cmu console` and `cmu explorer`) uses the network
selected with `cmu network use`, looked up in `~/.cmu-networks.json`. It skips
any `cmu.config` network, and cannot be combined with `-n`. With no network
selected, it stops and says so. `deploy -g` and `console -g` sign only with the
wallet selected with `cmu wallet use`: `PRIVATE_KEY` (including one from
`.env`) and `wallet.privateKey` in `cmu.config` are ignored, with a warning for
`PRIVATE_KEY`.

```bash
cmu network save https://rpc.example.com --name testnet --symbol CMU
cmu network use testnet
cmu wallet use deployer
cmu deploy -g              # deploys to testnet
cmu deploy -n testnet      # same network by name, in a folder without cmu.config
cmu deploy -n mainnet      # in a folder with cmu.config: its networks.mainnet
```

The signing key follows the same order: `wallet.privateKey` in `cmu.config`,
else `PRIVATE_KEY` (from `.env` or the environment), else the wallet selected
with `cmu wallet use`.

`~/.cmu-networks.json` stores no chain ID, so for a saved network `cmu deploy`
asks the node for it before running any deploy script, and passes it on as
`CMU_CHAIN_ID`. If the node cannot be reached or reports no usable chain ID,
the deploy stops there, naming the endpoint with any credentials masked.
`cmu deploy --config` does not contact the node and shows the chain ID as not
configured.

The network is checked before anything slow or risky: without a config, before
the trust prompt; with one, right after the prompt (the config is code) and
before compiling. The session password is asked for last.

`cmu create` asks whether the new project uses the global networks (the
default) or a config of its own. Without a terminal it does not ask and uses
the default; `--local-config` writes a `cmu.config` without asking
(`cmu.config.ts` for TypeScript, `cmu.config.js` for JavaScript). Projects that
already have a `cmu.config` keep working unchanged.

## 📁 Project Structure

When you scaffold a new project using `cmu create`, the following pristine directory structure is generated to separate concerns and organize your workflow:

- 📜 `contracts/`: For your raw Solidity smart contracts. This is where your core on-chain logic and magic resides!
- 🚀 `deploy/`: For sequential deployment scripts. Scripts here are executed natively in alphanumeric order (e.g., `01_token.ts`, `02_dao.ts`) when you deploy.
- 💾 `deployments/`: Deployment records, one per network and contract: `deployments/<network>/<Contract>.json`, holding the address, chain ID, deployer, transaction hash, block number, block time and a hash of the deployed code. `cmu deploy` writes them itself by reading the chain after your scripts run, so hand-written scripts are covered too. The ABI stays in `artifacts/`. A redeploy overwrites the record; `deployments/local/` is gitignored, other networks' records are meant to be committed.
  - Not detected: contracts created by another contract (factories), contracts deployed with a key other than the one `cmu deploy` injects, and contracts whose artifact still has unlinked library placeholders (listed as `(unrecognised)` in the summary). A deploy that spans more than 1000 blocks is not recorded.
  - Older scaffolds wrote a flat `deployments/<Contract>.json`; CointMU never reads that file.
- 🛠️ `scripts/`: For ad-hoc utility scripts. Use this sandbox directory for tasks like checking balances, interacting with deployed contracts, or database seeding.
- ⚙️ `cmu.config.ts` / `cmu.config.js` (only for a project with its own config): where the project defines its target networks, RPC URLs, chain IDs and compiler settings. By default `cmu create` writes none, and the project uses the networks saved in `~/.cmu-networks.json`; see [Global networks and project config](#global-networks-and-project-config).
- 🔐 `.env`: For sensitive variables like private keys. (A `.env.example` is generated for you automatically!)

The `cmu create` command now offers these templates: `blank`, `erc20`, `erc721`, `erc1155`, `dao`, `marketplace`, `staking`, `airdrop`, `vault`, and `kyberion`.

## 🔐 Trust Model

> [!WARNING]
> **Never run `cmu deploy`, `cmu compile`, `cmu test`, `cmu console`, `cmu explorer` or `cmu audit` in a project you did not write or do not trust.** Read `deploy/` and `cmu.config.ts` before the first run, the same way you would read any script before executing it.

`cmu deploy` and `cmu compile` **execute arbitrary code from the project directory**:

- every `.ts`/`.js` file in `deploy/` is run as a program, and receives your decrypted `PRIVATE_KEY` through the environment so it can sign transactions;
- every test file `cmu test` hands to mocha (`test/**/*.ts`, or `test/**/*.js` for a JavaScript suite) is run as a program, with your full environment — including anything in `.env` — and a `PRIVATE_KEY` for a devnet account, and so is anything mocha's own config (`.mocharc.*`, or the `mocha` key of `package.json`) loads with `require` or `spec`;
- `cmu audit` runs `npx solhint`, which prefers the project's `node_modules/.bin/solhint`, `require()`s a JavaScript solhint config, and loads the plugins and shareable configs it names from the project's `node_modules`; `cmu audit --fix` also lets npm install, and run the install scripts of, whatever `package.json` names;
- `cmu.config.ts` / `cmu.config.js`, when the project has one, is `require()`d from the current working directory, by `cmu compile`, `cmu test`, `cmu deploy`, `cmu console` and `cmu explorer` alike. `~/.cmu-networks.json`, which a project without a config uses, is read as JSON and never executed;
- `cmu console` then runs whatever you type at the prompt, with your full environment and the key it decrypted for `signer`.

This is by design and cannot be removed without breaking deployment itself — it is the same trust model as Hardhat, Foundry and Truffle. A deploy script that wants to exfiltrate your key only has to read `process.env.PRIVATE_KEY`, and encrypting `.cmu-session` at rest does not help once the script is running.

**The active wallet follows you into every project.** `cmu wallet use` stores the session in `~/.cmu-session`, and every folder without its own `.cmu-session` uses it - including a repository you cloned a minute ago. Running `cmu deploy` or `cmu console` there offers that wallet's key to the project's code as soon as you type its password. What stands in the way is the same as before: the file list and confirmation below, which come before any project code runs; the password prompt, which names the address and needs a terminal; and the encryption of the key at rest. To keep an unfamiliar project away from your main wallet, give that folder a throwaway one with `cmu wallet use <throwaway> --local`.

To make the boundary explicit, the CLI lists every file it is about to execute and asks for confirmation first:

```text
warning: the following project files will be executed as code:
      cmu.config.ts  ->  /home/you/my-dapp/cmu.config.ts
      00_deploy.ts   ->  /home/you/my-dapp/deploy/00_deploy.ts

    They run with your full environment, including the PRIVATE_KEY decrypted from
    your session and injected for deploy scripts, and can do anything your user
    account can. This is the same trust model as Hardhat, Foundry and Truffle;
    see the 'Trust Model' section of the README.

? Execute these files? (y/N)
```

`cmu compile` and `cmu explorer` load `cmu.config.ts` but never resolve a key, and `cmu console --no-signer` never unlocks one, so they print the same file list with wording that claims no more than they do — no `PRIVATE_KEY` sentence, and an explicit note that the command does not sign anything and does not unlock your session.

`cmu test` lists `cmu.config.ts`, mocha's config files (`.mocharc.*`, and `package.json` when it has a `mocha` key) and every test file mocha will run, including those in subdirectories, and says that they get your full environment (`.env` and shell) and a devnet `PRIVATE_KEY`. It asks before compiling, so declining runs nothing. With no test file in `test/` it fails before compiling instead of starting mocha with nothing to confirm. A long list is cut after 20 files with a count of the rest.

`cmu audit` lists the project files that decide what it runs — `.npmrc`, any solhint config, `node_modules/.bin/solhint`, and `package.json` when it has a `solhint` key or `--fix` is given — and asks before `npm audit` starts. A project with none of them is audited without a prompt, since only the registry's solhint would run.

`cmu compile` and `cmu deploy` refuse to write through a symbolic link: when `artifacts/`, an artifact file, `deployments/` or `deployments/<network>/` is a link, which git keeps in a clone, the command stops with an error naming it instead of overwriting what it points to.

Pass `-y` / `--yes` to skip the prompt in CI or other non-interactive use:

```bash
cmu deploy --yes
cmu compile --yes
cmu test --yes
cmu console --yes
cmu explorer --block 0 --yes
cmu audit --yes
```

When stdin is not a TTY and `--yes` was not given, the command **fails with an error instead of continuing**. The prompt is not silently skipped just because nobody is watching — an unattended run of an untrusted project is exactly the case this gate exists for.

The project's `.env` is read only after this confirmation (or `--yes`), never before it. Commands with no project files to confirm, such as `cmu update`, `cmu wallet`, `cmu compile` in a folder without `cmu.config` or `cmu audit` in a project without the files listed above, do not read `.env` at all, so a cloned repository cannot use it to set `NODE_OPTIONS`, `npm_config_*` or similar variables for the child processes those commands start.

> Note: this confirmation reduces the chance of executing a hostile project by accident. It is not a sandbox — once you confirm, the scripts have full access to your environment. Sandboxed execution is tracked separately.

## 👛 Named Wallets

Save each key once under a name, then pick the active one:

```bash
cmu wallet create --save dev # new wallet: prompts for a password (twice), prints the mnemonic
cmu wallet save deployer     # existing key: prompts for it and a password (twice)
cmu wallet save admin        # every wallet has its own password
cmu wallet save old --session # keep the active session's key; opens with the session password
cmu wallet list              # names and addresses; no password needed
cmu wallet use deployer      # prompts for deployer's password; active in every project
cmu wallet use admin --local # this folder only: writes ./.cmu-session
cmu wallet delete admin      # asks first; --yes skips the question
```

- **Saved wallets and the active wallet are global; a folder can override
  the active one.** Wallets live in `~/.cmu-wallets.json`, the active session
  in `~/.cmu-session`. A folder with its own `.cmu-session` uses that file
  instead, and only that file is read there. cmu reads
  `./.cmu-session` when it exists and `~/.cmu-session` otherwise.
- **`cmu wallet use` writes the session in effect.** In a folder with its own
  `.cmu-session` it replaces that one; anywhere else it replaces
  `~/.cmu-session`, and every folder without an override follows.
  `--local` creates (or replaces) `./.cmu-session` on purpose, so two projects
  can use different wallets at the same time. `use` ends by naming the file it
  wrote. `cmu wallet info` shows which file is in effect, and
  `cmu wallet list` marks the wallet it holds.
- **The active network lives in the same file.** `cmu network use` switches
  it in the session in effect, so a folder's override has its own network.
  `cmu deploy`, `cmu console` and `cmu explorer` do not follow it: they use
  the project's `cmu.config` (`defaultNetwork`, `-n`) when it has one, else
  the network `-n` names in `~/.cmu-networks.json`, else the local devnet -
  see [Global networks and project config](#global-networks-and-project-config).
- **`cmu network delete` checks the sessions it can find.** It refuses a
  network that the session in effect or `~/.cmu-session` has active, names
  the file, and says how to switch it away; for `~/.cmu-session` from a
  folder with an override, run `cmu network use <name>` in a folder without
  one, such as your home folder. A `.cmu-session` in another folder cannot be
  found - cmu keeps no list of projects - so after a delete such a session
  may point at a network that is gone. Its commands then fail, saying the
  network is no longer saved, until `cmu network use <name>` is run there.
- **Project files stay per project.** `.env` (`PRIVATE_KEY`),
  `deployments/<network>/` and `cmu.config.*` are read from the project as
  before; only the active wallet and network moved to `~/.cmu-session`. A
  project without `cmu.config.*` takes its networks from
  `~/.cmu-networks.json`.
- **Existing project sessions keep working.** A `.cmu-session` already in a
  project is an override: it is used there, unchanged, and is neither moved
  nor deleted. To use the global session in that folder, move the file
  out of the way.
- **Same encryption as the session.** Each key is stored with AES-256-GCM and a
  PBKDF2-derived key, exactly like `.cmu-session`; only the name and address
  are stored in plaintext. `use` copies the encrypted key into the session
  file, so `cmu deploy` asks for that wallet's password.
- **`use` keeps your network.** The active network of the session in effect
  carries over - into a new `--local` override too.
- **`create --save` does not activate the wallet.** Run `cmu wallet use <name>`
  to make it the active wallet (`--local` for one folder). The private key is
  never printed; the mnemonic is printed once and is the only backup, since
  the store keeps just the encrypted key.
- **Deleting is local to the store.** A session made with
  `cmu wallet use <name>` - `~/.cmu-session` or a folder's `.cmu-session` -
  keeps its own encrypted copy and keeps working. cmu keeps no other copy of a
  deleted wallet's key.
- **Names** are 1-32 lowercase letters, digits, `-` or `_`. Saving under a name
  that is taken is refused - delete the old wallet first.
- **`cmu wallet login` and `cmu wallet create --login` were removed in
  1.6.0** (deprecated since 1.5.0). They exit 1 and print
  `removed; use wallet save + wallet use (or wallet create --save)` to stderr,
  before any prompt. Use `cmu wallet save <name>` + `cmu wallet use <name>`,
  or `cmu wallet create --save <name>` then `cmu wallet use <name>`. A
  `.cmu-session` written by `login` stays valid - the file format did not
  change - so `deploy`, `console`, `transfer` and the rest keep using it with
  its password.
- **A key that is not saved is never replaced without asking.** `use` checks
  the file it is about to write - `~/.cmu-session` or `./.cmu-session`, named
  in the question - before any prompt. A backup it keeps is written next to
  that file. If it holds a key whose address is not a
  saved wallet - such as one written by `login` or `create --login` before
  1.6.0 - it names that address and asks
  `Replace it anyway? (y/N)`. Answering no (or Ctrl-C) leaves the file as it
  was and exits 1; replacing it deletes that key for good. Keep it first with
  `cmu wallet save <name> --session`: it copies the encrypted key into
  `~/.cmu-wallets.json` without decrypting it, so it needs no terminal and
  the saved wallet opens with the session's password. A key this version of
  cmu cannot open (written by cmu 1.3.1 or older, before AES-GCM) gets the
  same question, and so does a file that is not valid JSON, since cmu cannot
  tell whether it holds a key. On yes, `use` first copies that file to
  `.cmu-session.bak-<time>` next to it, owner-only; `save --session` cannot
  keep such a key. Only a session with no key - missing, blank, or valid JSON
  without an encrypted key - is replaced without a question.

**Prompts need a terminal.** `save`, `create --save`, `use` and `delete` without `--yes`
fail with an error when stdin is not a TTY instead of hanging. So does the
replace question above; there is no flag to skip it. `save --session` asks
nothing and works anywhere. In CI, set
`PRIVATE_KEY` instead - `cmu deploy` uses it before any session.

**File permissions.** On Linux and macOS, `~/.cmu-wallets.json`,
`~/.cmu-session` and a folder's `.cmu-session` are written with mode `0600`
(owner only), and an existing file with a looser mode is tightened on the next
write. On Windows `~` is your user profile folder (`%USERPROFILE%`). All are written to a temp
file and renamed into place, so an interrupted write leaves the old file
intact. On Windows, `chmod` only
toggles the read-only attribute: the file is protected by the ACL it inherits
from your user profile folder (by default you, SYSTEM and Administrators), and
the keys inside still need their password.

**Windows terminals.** Git Bash (mintty) does not present itself as a TTY, so
the prompts above refuse to run there. Use Windows Terminal, PowerShell or
`cmd`, or prefix the command with `winpty` (`winpty cmu wallet save dev`,
`winpty cmu wallet create --save dev`).

## 💸 Sending coins

```bash
cmu wallet transfer 0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC 1.5
cmu wallet tf 0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC 0.25 --yes
```

`transfer` sends from the wallet in the active session (this folder's
`.cmu-session`, else `~/.cmu-session`; the summary names it), on its
active network (the same ones `cmu wallet balance` uses). It checks
everything it can before asking for anything:

- `<to>` must be a `0x`-prefixed 40-digit hex address. ENS names are not
  resolved, and a mixed-case address with a wrong checksum is rejected.
- `<amount>` is in the network's native coin (the summary shows its symbol,
  see `--symbol` above): a plain positive decimal such as `1`, `0.5` or
  `0.000000000000000001`, at most 18 decimals. No sign, exponent,
  separators, `1.` or `.5`.
- The balance must cover the amount **plus the maximum fee**. The fee is
  capped up front (EIP-1559 `maxFeePerGas`, or `gasPrice` on a chain
  without it), so the actual fee is never higher than the one shown.
- The recipient must accept a plain coin transfer. If a contract would reject the
  transfer, it stops here.

Only then does it ask for the session password, show a summary (network,
chain ID, from, to, amount and max fee) and ask `Send this transaction?`,
which defaults to **No**.

- `-y, --yes` skips that one question and **nothing else**. Every check
  above still applies, and sending to the zero address (which burns the
  funds) is refused under `--yes`, so a burn always needs an interactive
  confirmation.
- Warnings are printed for the zero address, for sending to yourself, and
  for a recipient that is a contract.
- The key always comes from the session file. `PRIVATE_KEY` (including one
  loaded from `.env`) is **ignored** here, with a warning, so that the
  account that pays is always the one shown.
- The session password has to be typed, so `transfer` needs a terminal.
  Without one it fails, with or without `--yes`.

After sending, the transaction hash is printed straight away. `transfer`
then waits up to 120 seconds for one confirmation and prints the block
and the new balance. If no confirmation comes, the hint depends on the
node: the local DevNet mines each transaction at once, so a timeout there
means the node stopped or dropped it; a geth node only makes blocks while it
mines, so one that is not mining leaves it pending until its operator starts.
Either way, check `cmu wallet balance` before sending again.

| Exit code | Meaning                                                                                                                                                                                                                                                  |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0`       | Sent and confirmed in a block.                                                                                                                                                                                                                           |
| `1`       | **Nothing was sent**: refused, aborted, or failed before sending. There are two exceptions, and the error says which: a transaction that was mined but reverted (the fee was paid), and a network error while broadcasting (it may still have gone out). |
| `2`       | The transaction **was sent but is not confirmed yet**. Do **not** retry before checking `cmu wallet balance`: a retry can send the funds twice.                                                                                                          |

## 🔄 Updating

To upgrade an existing global install to the latest published release:

```bash
cmu update
```

To pin a specific published version instead of the latest:

```bash
cmu update --to 1.3.1
```

`cmu update` installs from the npm registry, so it always matches what a fresh `npm install -g cointmu-cli` would give you.

> **Stuck on 1.3.2 or older?** Those builds updated from git, which npm 12+ blocks
> (`npm error code EALLOWGIT`). Escape once with `npm install -g cointmu-cli@latest`
> — from 1.3.3 onward `cmu update` goes through the registry and works normally.

<details>
<summary><b>Update notice</b>: when cmu tells you a new version is out, and how to turn it off</summary>

<br>

After `cmu create`, `cmu compile` or `cmu test` succeeds, cmu prints a short
box on stderr when a newer version is published (patch releases included):
`Update available <current> → <latest>` and `Run cmu update to update`. It
uses [update-notifier](https://github.com/sindresorhus/update-notifier): at
most once a day a background process asks the npm registry for the latest
version, and the next run shows the result once. The first check runs a day
after the first such command, so a fresh install shows nothing at first.

No other command shows it or loads the checker, and it never appears when the
command fails, in CI, when stdout or stderr is not a terminal, or when cmu
runs through npm or yarn (`npm run`, `npx`). To turn it off, set
`CMU_NO_UPDATE_CHECK=1` or `NO_UPDATE_NOTIFIER` (any value). Its state lives
in `~/.config/configstore/update-notifier-cointmu-cli.json`
(`%USERPROFILE%\.config\...` on Windows, `$XDG_CONFIG_HOME/configstore/` when
that is set), not next to the `~/.cmu-*` files.

</details>

<details>
<summary><b>Announcements</b>: notices from the CointMU admins, and when they stay hidden</summary>

<br>

Before a command runs, cmu may print one line per announcement on stderr,
coloured by type (info blue, update green, maintenance yellow, warning red),
such as `[maintenance] RPC restart: The node restarts at 23:00.`

The notice reads only a local cache, `~/.cmu-announcements.json`, so no
command waits on the network. At most every 6 hours a background process
fetches the signed feed from `https://10.64.24.104/v1/announcements`
(campus network and ZeroTier only), trusts nothing but the CointMU telemetry
server's pinned key, checks the admins' signature, and updates the cache for
the next run. Off campus the fetch fails quietly and nothing changes. A feed
with a wrong key or signature is never shown, and a cached feed is dropped
24 hours after it was signed.

Nothing is shown when stderr is not a terminal, when `NO_COLOR` is set, in
CI (`CI` or `CONTINUOUS_INTEGRATION`), or for a command given `--json`. To
turn announcements off, set `CMU_NO_ANNOUNCEMENTS=1`: cmu then neither shows
them nor fetches the feed. A build from source shows announcements only when it was built with
`CMU_ANNOUNCE_SIGNER` set to the admins' address.

</details>

<details>
<summary><b>Upgrade note</b>: an existing <code>~/.cmu-session</code> becomes the global session</summary>

<br>

**Who is affected.** Anyone who ran `cmu wallet use` (or `cmu wallet login`
before 1.6.0) with the home directory as the working folder. That wrote
`~/.cmu-session` (`%USERPROFILE%\.cmu-session` on Windows), which older
releases read only when cmu ran in the home directory itself.

**What happens.** After the upgrade, that same file is the global session
([Named Wallets](#-named-wallets)). Every folder without its own
`.cmu-session` uses its wallet and network - including projects you clone
later - and `cmu deploy` / `cmu console` there offer its key to the project's
code once you type its password. There is no prompt or opt-in, and the upgrade
neither moves nor changes the file. Folders with their own `.cmu-session`
keep using that file.

**How to check.** Run `cmu wallet info` in a project folder without its own
`.cmu-session`. `Session file : ~/.cmu-session` means the global file is in
effect there, and `Address` names its wallet. If there is no global session,
`cmu wallet info` there fails with `no active session`.

**How to keep it separate.**

- Move it out of the home directory, for example
  `mv ~/.cmu-session ~/cmu-session.old`, or into the project it was meant for
  as that folder's `.cmu-session`. The file keeps its password. Folders
  without an override then have no session until you run `cmu wallet use <name>`.
- Or keep it global and give a folder its own wallet with
  `cmu wallet use <name> --local`: that writes `./.cmu-session` in that folder
  only and leaves `~/.cmu-session` unchanged. Run from the home directory,
  `--local` writes `~/.cmu-session` itself, since there the two are the same file.

</details>

## 🤝 Contributing

Bug reports, ideas and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request, and report security issues privately as described in [SECURITY.md](SECURITY.md).

## 📄 License

Released under the [MIT License](LICENSE).

---

<div align="center">

Happy building on CointMU! 🎉

<sub><a href="#readme-top">Back to top ↑</a></sub>

</div>
