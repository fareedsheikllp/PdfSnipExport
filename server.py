import io
import json
import logging
import re
import os
import sys
import subprocess
from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
import pdfplumber
from PIL import Image, ImageEnhance, ImageFilter
import pytesseract
from pytesseract import Output

# Configure Tesseract path for bundled distribution
if getattr(sys, 'frozen', False):
    # Running as compiled executable
    base_dir = os.path.dirname(sys.executable)
else:
    # Running as script
    base_dir = os.path.dirname(os.path.abspath(__file__))

# Point to bundled Tesseract
tesseract_path = os.path.join(base_dir, 'tesseract', 'tesseract.exe')
pytesseract.pytesseract.tesseract_cmd = tesseract_path

# Set tessdata path
tessdata_path = os.path.join(base_dir, 'tesseract', 'tessdata')
os.environ['TESSDATA_PREFIX'] = tessdata_path

print(f"Tesseract configured at: {tesseract_path}")

# Add debug code to test which Tesseract is being used
try:
    result = subprocess.run([tesseract_path, '--version'], capture_output=True, text=True)
    print(f" BUNDLED Tesseract version: {result.stdout.split()[1]}")
    print(f" BUNDLED Tesseract working from: {tesseract_path}")
except Exception as e:
    print(f" BUNDLED Tesseract failed: {e}")
    print(" Will fall back to system Tesseract")

# Initialize logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = Flask(__name__)
CORS(app)

def enhance_image_for_ocr(image):
    """Enhance image quality for better OCR"""
    if image.mode != 'L':
        image = image.convert('L')
    
    enhancer = ImageEnhance.Contrast(image)
    image = enhancer.enhance(2.0)
    
    enhancer = ImageEnhance.Sharpness(image)
    image = enhancer.enhance(2.0)
    
    width, height = image.size
    image = image.resize((width * 2, height * 2), Image.Resampling.LANCZOS)
    
    return image

def extract_words_with_better_ocr(image):
    """Extract words using improved Tesseract settings"""
    enhanced_image = enhance_image_for_ocr(image)
    custom_config = r'--oem 3 --psm 6'
    
    try:
        ocr_data = pytesseract.image_to_data(
            enhanced_image, 
            output_type=Output.DICT,
            config=custom_config
        )
        
        words = []
        for i, text in enumerate(ocr_data['text']):
            text = text.strip()
            if text and int(ocr_data['conf'][i]) > 20:
                x0 = ocr_data['left'][i] // 2
                y0 = ocr_data['top'][i] // 2
                width = ocr_data['width'][i] // 2
                height = ocr_data['height'][i] // 2
                
                words.append({
                    'text': text,
                    'x0': x0,
                    'x1': x0 + width,
                    'top': y0,
                    'bottom': y0 + height
                })
        
        logger.info(f"Enhanced OCR extracted {len(words)} words")
        return words
        
    except Exception as e:
        logger.error(f"Enhanced OCR failed: {e}")
        return []

def process_scotia_exact_columns(raw_rows):
    """Scotia Bank processor - groups descriptions and keeps exact column values"""
    logger.info(f" Processing {len(raw_rows)} Scotia Bank rows")
    
    # Step 1: Group rows into transactions (description grouping only)
    grouped_transactions = []
    current_transaction = None
    
    for row_idx, row in enumerate(raw_rows):
        # Ensure we have exactly 5 columns
        while len(row) < 5:
            row.append('')
        
        date_cell = (row[0] or '').strip()
        desc_cell = (row[1] or '').strip()
        col3_cell = (row[2] or '').strip()
        col4_cell = (row[3] or '').strip()
        col5_cell = (row[4] or '').strip()
        
        # Skip header rows
        if any(keyword in date_cell.lower() for keyword in ['date', 'transaction', 'activity']):
            continue
        
        # New transaction starts with a date
        if re.match(r'^\d{2}/\d{2}/\d{4}', date_cell):
            # Save previous transaction
            if current_transaction:
                grouped_transactions.append(current_transaction)
            
            # Start new transaction - store EXACT column values
            current_transaction = {
                'date': date_cell,
                'description_parts': [desc_cell] if desc_cell else [],
                'withdrawal_col': col3_cell,
                'deposit_col': col4_cell,
                'balance_col': col5_cell
            }
        
        # Continuation of existing transaction (description only)
        elif current_transaction:
            if desc_cell:
                current_transaction['description_parts'].append(desc_cell)
            
            # For continuation rows, only merge if the main row was missing values
            if not current_transaction['withdrawal_col'] and col3_cell:
                current_transaction['withdrawal_col'] = col3_cell
            if not current_transaction['deposit_col'] and col4_cell:
                current_transaction['deposit_col'] = col4_cell
            if not current_transaction['balance_col'] and col5_cell:
                current_transaction['balance_col'] = col5_cell
    
    if current_transaction:
        grouped_transactions.append(current_transaction)
    
    logger.info(f" Grouped into {len(grouped_transactions)} transactions")
    
    # Step 2: Build final output with EXACT column preservation
    final_transactions = []
    
    for trans_idx, trans in enumerate(grouped_transactions):
        # Build description
        description = ' '.join(trans['description_parts']).strip()
        
        # Use EXACT column values
        withdrawal = trans['withdrawal_col']
        deposit = trans['deposit_col']
        balance = trans['balance_col']
        
        # Build final transaction
        final_transaction = [
            trans['date'],
            description,
            withdrawal,
            deposit,
            balance
        ]
        
        final_transactions.append(final_transaction)
        
        logger.debug(f"Transaction {trans_idx + 1}: {final_transaction}")
    
    logger.info(f" Processed {len(final_transactions)} Scotia transactions")
    return final_transactions

def process_rbc_chequing_statement_fixed(raw_rows):
    """
    RBC processor - merges split descriptions, preserves separate transactions
    Rule: Only merge when a long description is split into multiple lines
    """
    logger.info(f" Processing {len(raw_rows)} RBC Chequing rows")
    
    # Debug: Show all raw rows first
    logger.info(" RBC RAW ROWS DEBUG:")
    for i, row in enumerate(raw_rows):
        logger.info(f"  Raw row {i+1}: {row}")
    
    grouped_transactions = []
    current_transaction = None
    
    for row_idx, row in enumerate(raw_rows):
        # Ensure we have exactly 5 columns
        while len(row) < 5:
            row.append('')
        
        date_cell = (row[0] or '').strip()
        desc_cell = (row[1] or '').strip()
        debit_cell = (row[2] or '').strip()
        credit_cell = (row[3] or '').strip()
        balance_cell = (row[4] or '').strip()
        
        logger.debug(f"Row {row_idx+1}: Date='{date_cell}', Desc='{desc_cell}', Debit='{debit_cell}', Credit='{credit_cell}', Balance='{balance_cell}'")
        
        # Skip header rows
        if any(keyword in desc_cell.lower() for keyword in ['description', 'cheques & debits', 'deposits & credits', 'balance']):
            continue
        if any(keyword in date_cell.lower() for keyword in ['date']):
            continue
        
        # Skip completely empty rows
        if not any([date_cell, desc_cell, debit_cell, credit_cell, balance_cell]):
            continue
        
        # Handle special rows (ALWAYS include these)
        if 'opening balance' in desc_cell.lower():
            grouped_transactions.append(['', 'Opening balance', '', '', balance_cell])
            logger.info(f" Opening balance: {balance_cell}")
            continue
            
        if 'closing balance' in desc_cell.lower():
            grouped_transactions.append(['', 'Closing balance', '', '', balance_cell])
            logger.info(f" Closing balance: {balance_cell}")
            continue
            
        if 'account fees' in desc_cell.lower() or 'account fees:' in desc_cell.lower():
            grouped_transactions.append(['', desc_cell, '', '', ''])
            logger.info(f" Account fees: {desc_cell}")
            continue
        
        # Check if this starts a new transaction (has a date)
        if re.match(r'^\d{1,2}\s+[A-Za-z]{3}', date_cell):
            # Save previous transaction if exists
            if current_transaction:
                grouped_transactions.append(current_transaction)
                logger.info(f" Completed transaction: {current_transaction}")
            
            # Start new transaction
            current_transaction = [date_cell, desc_cell, debit_cell, credit_cell, balance_cell]
            logger.info(f" New transaction started: {current_transaction}")
        
        # Check if this is a description continuation (no date, but has description, no amounts)
        elif current_transaction and desc_cell and not debit_cell and not credit_cell and not balance_cell:
            # This is likely a continuation of the description
            if current_transaction[1]:
                current_transaction[1] += ' ' + desc_cell
            else:
                current_transaction[1] = desc_cell
            logger.info(f" Description continued: {current_transaction[1]}")
        
        # Handle rows with amounts but no date (separate transactions)
        elif desc_cell and (debit_cell or credit_cell or balance_cell):
            # Save previous transaction if exists
            if current_transaction:
                grouped_transactions.append(current_transaction)
                logger.info(f" Completed transaction: {current_transaction}")
                current_transaction = None
            
            # This is a separate transaction without a date
            new_transaction = ['', desc_cell, debit_cell, credit_cell, balance_cell]
            grouped_transactions.append(new_transaction)
            logger.info(f" Standalone transaction: {new_transaction}")
    
    # Don't forget the last transaction
    if current_transaction:
        grouped_transactions.append(current_transaction)
        logger.info(f" Final transaction: {current_transaction}")
    
    logger.info(f" Successfully processed {len(grouped_transactions)} RBC transactions")
    return grouped_transactions

def process_generic_bank_statement(raw_rows, bank_name="Generic"):
    """
    Generic processor for banks that should preserve single-line transactions
    """
    logger.info(f" Processing {len(raw_rows)} {bank_name} rows")
    
    processed_transactions = []
    
    for row_idx, row in enumerate(raw_rows):
        # Ensure we have enough columns
        while len(row) < 5:
            row.append('')
        
        date_cell = (row[0] or '').strip()
        desc_cell = (row[1] or '').strip()
        
        # Skip header rows
        if any(keyword in desc_cell.lower() for keyword in ['date', 'description', 'transaction', 'activity']):
            continue
        if any(keyword in date_cell.lower() for keyword in ['date']):
            continue
        
        # Skip completely empty rows
        if not any(cell.strip() for cell in row):
            continue
        
        # For single-line banks, each row is a separate transaction
        processed_transactions.append([cell.strip() for cell in row])
    
    logger.info(f" Processed {len(processed_transactions)} {bank_name} transactions")
    return processed_transactions

def process_rbc_chequing_statement_fixed(raw_rows):
    """
    RBC processor - handles both single-line and multi-line transactions
    Rule: If a transaction already has amounts, keep it as single line
    Only merge continuation lines that are pure description (no amounts)
    """
    logger.info(f" Processing {len(raw_rows)} RBC Chequing rows")
    
    grouped_transactions = []
    current_transaction = None
    
    for row_idx, row in enumerate(raw_rows):
        # Ensure we have exactly 5 columns
        while len(row) < 5:
            row.append('')
        
        date_cell = (row[0] or '').strip()
        desc_cell = (row[1] or '').strip()
        debit_cell = (row[2] or '').strip()
        credit_cell = (row[3] or '').strip()
        balance_cell = (row[4] or '').strip()
        
        # Skip header rows
        if any(keyword in desc_cell.lower() for keyword in ['description', 'cheques & debits', 'deposits & credits', 'balance']):
            continue
        if any(keyword in date_cell.lower() for keyword in ['date']):
            continue
        
        # Skip completely empty rows
        if not any([date_cell, desc_cell, debit_cell, credit_cell, balance_cell]):
            continue
        
        # Handle special rows
        if 'opening balance' in desc_cell.lower():
            grouped_transactions.append(['', 'Opening balance', '', '', balance_cell])
            continue
            
        if 'closing balance' in desc_cell.lower():
            grouped_transactions.append(['', 'Closing balance', '', '', balance_cell])
            continue
            
        if 'account fees' in desc_cell.lower():
            grouped_transactions.append(['', desc_cell, '', '', ''])
            continue
        
        # Check if this starts a new transaction (has a date)
        if re.match(r'^\d{1,2}\s+[A-Za-z]{3}', date_cell):
            # Save previous transaction if exists
            if current_transaction:
                grouped_transactions.append(current_transaction)
            
            # Start new transaction
            current_transaction = [date_cell, desc_cell, debit_cell, credit_cell, balance_cell]
            
            # If this transaction already has amounts, it's complete - don't merge
            if debit_cell or credit_cell or balance_cell:
                grouped_transactions.append(current_transaction)
                current_transaction = None
        
        # Pure description continuation (no amounts at all)
        elif current_transaction and desc_cell and not debit_cell and not credit_cell and not balance_cell:
            # Only merge if the current transaction doesn't have amounts yet
            if not current_transaction[2] and not current_transaction[3] and not current_transaction[4]:
                current_transaction[1] += ' ' + desc_cell
            else:
                # Current transaction is complete, start a new one
                grouped_transactions.append(current_transaction)
                current_transaction = ['', desc_cell, '', '', '']
        
        # Transaction with amounts but no date (separate standalone transaction)
        elif desc_cell and (debit_cell or credit_cell or balance_cell):
            # Save previous if exists
            if current_transaction:
                grouped_transactions.append(current_transaction)
                current_transaction = None
            
            # Add as standalone transaction
            grouped_transactions.append(['', desc_cell, debit_cell, credit_cell, balance_cell])
    
    # Don't forget the last transaction
    if current_transaction:
        grouped_transactions.append(current_transaction)
    
    logger.info(f" Successfully processed {len(grouped_transactions)} RBC transactions")
    return grouped_transactions
def process_cibc_chequing_statement(raw_rows):
    """
    CIBC Chequing processor - merges E-TRANSFER multi-line entries into single transactions
    Handles missing balance amounts and ensures proper merging
    
    Input example:
    ["May 1", "E-TRANSFER104978013170", "", "1,488.53", "-4,555,278.30"]
    ["", "Anthony Borges", "", "", ""]
    ["", "4506*******702", "", "", ""]
    
    Output:
    ["May 1", "E-TRANSFER104978013170 Anthony Borges 4506*******702", "", "1,488.53", "-4,555,278.30"]
    """
    
    logger = logging.getLogger(__name__)
    logger.info(f"Processing {len(raw_rows)} CIBC Chequing rows")
    
    # Debug: Show all raw rows first
    logger.info("CIBC RAW ROWS DEBUG:")
    for i, row in enumerate(raw_rows):
        logger.info(f"  Raw row {i+1}: {row}")
    
    grouped_transactions = []
    current_transaction = None
    i = 0
    
    while i < len(raw_rows):
        row = raw_rows[i]
        
        # Ensure we have exactly 5 columns
        while len(row) < 5:
            row.append('')
        
        date_cell = (row[0] or '').strip()
        desc_cell = (row[1] or '').strip()
        withdrawal_cell = (row[2] or '').strip()
        deposit_cell = (row[3] or '').strip()
        balance_cell = (row[4] or '').strip()
        
        logger.debug(f"Processing row {i+1}: Date='{date_cell}', Desc='{desc_cell}', W='{withdrawal_cell}', D='{deposit_cell}', B='{balance_cell}'")
        
        # Skip header rows
        if any(keyword in desc_cell.lower() for keyword in ['description', 'withdrawals', 'deposits', 'balance']):
            i += 1
            continue
        if 'date' in date_cell.lower():
            i += 1
            continue
        
        # Skip completely empty rows
        if not any([date_cell, desc_cell, withdrawal_cell, deposit_cell, balance_cell]):
            i += 1
            continue
        
        # Handle special standalone entries (opening balance, etc.)
        if any(keyword in desc_cell.lower() for keyword in ['opening balance', 'balance forward', 'closing balance']):
            grouped_transactions.append([date_cell, desc_cell, withdrawal_cell, deposit_cell, balance_cell])
            logger.info(f"Added special entry: {desc_cell}")
            i += 1
            continue
        
        # Check if this starts a new transaction (has a date)
        if re.match(r'^[A-Za-z]{3}\s+\d{1,2},', date_cell):
            # This is a new transaction with a date
            transaction_parts = [desc_cell]
            transaction_date = date_cell
            transaction_withdrawal = withdrawal_cell
            transaction_deposit = deposit_cell
            transaction_balance = balance_cell
            
            # Look ahead for continuation lines (recipient name, account number)
            j = i + 1
            while j < len(raw_rows):
                next_row = raw_rows[j]
                while len(next_row) < 5:
                    next_row.append('')
                
                next_date = (next_row[0] or '').strip()
                next_desc = (next_row[1] or '').strip()
                next_withdrawal = (next_row[2] or '').strip()
                next_deposit = (next_row[3] or '').strip()
                next_balance = (next_row[4] or '').strip()
                
                # Stop if we hit another transaction with a date
                if re.match(r'^[A-Za-z]{3}\s+\d{1,2},', next_date):
                    break
                
                # Stop if we hit a special entry
                if any(keyword in next_desc.lower() for keyword in ['opening balance', 'balance forward', 'closing balance']):
                    break
                
                # If this row has a description but no date, it's likely a continuation
                if next_desc and not next_date:
                    transaction_parts.append(next_desc)
                    
                    # Update amounts if they appear on continuation lines
                    if next_withdrawal and not transaction_withdrawal:
                        transaction_withdrawal = next_withdrawal
                    if next_deposit and not transaction_deposit:
                        transaction_deposit = next_deposit
                    if next_balance and not transaction_balance:
                        transaction_balance = next_balance
                    
                    j += 1
                elif not next_desc and not next_withdrawal and not next_deposit and not next_balance:
                    # Empty row, skip it
                    j += 1
                else:
                    # This row has amounts but no description - might be amounts for current transaction
                    if (next_withdrawal or next_deposit or next_balance) and not transaction_balance:
                        if next_withdrawal and not transaction_withdrawal:
                            transaction_withdrawal = next_withdrawal
                        if next_deposit and not transaction_deposit:
                            transaction_deposit = next_deposit
                        if next_balance and not transaction_balance:
                            transaction_balance = next_balance
                        j += 1
                    else:
                        break
            
            # Create the merged transaction
            merged_description = ' '.join(transaction_parts)
            final_transaction = [transaction_date, merged_description, transaction_withdrawal, transaction_deposit, transaction_balance]
            grouped_transactions.append(final_transaction)
            logger.info(f"Created merged transaction: {final_transaction}")
            
            # Move to the next unprocessed row
            i = j
            
        else:
            # Standalone transaction (no date)
            if desc_cell and (withdrawal_cell or deposit_cell or balance_cell):
                grouped_transactions.append(['', desc_cell, withdrawal_cell, deposit_cell, balance_cell])
                logger.info(f"Added standalone transaction: {desc_cell}")
            i += 1
    
    logger.info(f"Successfully processed {len(grouped_transactions)} CIBC transactions")
    
    # Debug output - show final results
    logger.info("CIBC FINAL RESULTS:")
    for i, trans in enumerate(grouped_transactions):
        logger.info(f"  Transaction {i+1}: {trans}")
    
    return grouped_transactions

def process_national_bank_statement(raw_rows):
    """
    National Bank processor - clean single-line format with date cleaning
    """
    logger.info(f" Processing {len(raw_rows)} National Bank rows")
    
    def clean_date_field(date_str):
        """Clean date field by removing special characters, fixing OCR errors, and validating range"""
        if not date_str:
            return ''
        
        # First fix OCR errors before cleaning
        text = str(date_str).strip()
        # Fix common OCR errors
        text = text.replace('O', '0')  # O -> 0
        text = text.replace('«', '')   # Remove «
        text = text.replace('(', '')   # Remove (
        text = text.replace(')', '')   # Remove )
        
        # Remove all non-digit characters
        cleaned = re.sub(r'[^\d]', '', text)
        
        # Convert to integer to validate range
        if cleaned.isdigit():
            day_num = int(cleaned)
            # Only accept valid days 01-31
            if 1 <= day_num <= 31:
                return str(day_num).zfill(2)  # Ensure 2-digit format
        
        return ''  # Return empty if invalid
    
    def clean_amount_field(amount_str):
        """Clean amount field by fixing decimal points and formatting"""
        if not amount_str:
            return ''
        
        # Clean the string but preserve existing decimals
        text = str(amount_str).strip()
        
        # Remove any non-digit, non-decimal characters except commas
        cleaned = re.sub(r'[^\d.,]', '', text)
        
        # Remove commas (thousands separators)
        cleaned = cleaned.replace(',', '')
        
        if not cleaned:
            return ''
        
        # If already has decimal point, keep it as is
        if '.' in cleaned:
            try:
                float(cleaned)
                return cleaned
            except ValueError:
                return ''
        
        # If no decimal point and length > 2, add decimal before last 2 digits
        # But only for numbers that look like they need decimals (length > 4)
        if len(cleaned) > 4:
            # Insert decimal point before last 2 digits for amounts like "2494171" -> "24941.71"
            cleaned = cleaned[:-2] + '.' + cleaned[-2:]
        
        # Validate it's a proper number
        try:
            float(cleaned)
            return cleaned
        except ValueError:
            return amount_str  # Return original if can't parse
    
    processed_transactions = []
    
    for row_idx, row in enumerate(raw_rows):
        # Ensure we have exactly 6 columns for National Bank format
        while len(row) < 6:
            row.append('')
        
        mm_cell = (row[0] or '').strip()
        dd_cell = (row[1] or '').strip()
        desc_cell = (row[2] or '').strip()
        debit_cell = (row[3] or '').strip()
        credit_cell = (row[4] or '').strip()
        balance_cell = (row[5] or '').strip()
        
        # Skip header rows
        if any(keyword in desc_cell.lower() for keyword in ['description', 'debit', 'credit', 'balance']):
            continue
        if 'mm' in mm_cell.lower() or 'dd' in dd_cell.lower():
            continue
        
        # Skip completely empty rows
        if not any([mm_cell, dd_cell, desc_cell, debit_cell, credit_cell, balance_cell]):
            continue
        
        # Clean date fields
        mm_clean = clean_date_field(mm_cell)
        dd_clean = clean_date_field(dd_cell)
        
        # Clean amount fields
        debit_clean = clean_amount_field(debit_cell)
        credit_clean = clean_amount_field(credit_cell)
        balance_clean = clean_amount_field(balance_cell)
        
        # Combine MM DD into a single date column
        date_combined = f"{mm_clean} {dd_clean}".strip() if mm_clean or dd_clean else ''
        
        processed_transactions.append([
            date_combined, 
            desc_cell, 
            debit_clean, 
            credit_clean, 
            balance_clean
        ])
    
    logger.info(f" Processed {len(processed_transactions)} National Bank transactions")
    return processed_transactions

# SIMPLE FIX: Just replace your existing TD Bank processor function
# Don't add any new extraction methods, just fix the existing processor

# Replace your process_td_bank_statement_aggressive function with this enhanced version

def process_td_bank_statement_aggressive(raw_rows):
    """
    EXACT ONLY TD Bank processor - ONLY uses values that actually exist in extraction
    NO fabrication, NO invention, NO moving data between columns
    """
    logger.info(f"🏦 EXACT ONLY TD BANK PROCESSOR - Processing {len(raw_rows)} rows")
    
    # Debug: Show raw data
    logger.info("🔍 TD BANK RAW EXTRACTION:")
    for i, row in enumerate(raw_rows):
        logger.info(f"  Row {i+1}: {row}")
    
    VALID_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 
                   'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
    
    def format_amount_exact(amount_str):
        """Format amount exactly as extracted - no changes to value"""
        if not amount_str or not str(amount_str).strip():
            return ''
        
        cleaned = str(amount_str).strip().replace(',', '')
        cleaned = re.sub(r'[^\d.]', '', cleaned)
        
        if not cleaned or cleaned == '.':
            return ''
        
        # Only format for display, don't change the actual value
        if '.' in cleaned:
            parts = cleaned.split('.')
            whole = parts[0]
            decimal = parts[1][:2] if len(parts) > 1 and parts[1] else '00'
        else:
            whole = cleaned
            decimal = '00'
        
        if not whole:
            return ''
        
        # Add commas for readability only
        if len(whole) > 3:
            formatted = ''
            for i, digit in enumerate(reversed(whole)):
                if i > 0 and i % 3 == 0:
                    formatted = ',' + formatted
                formatted = digit + formatted
            whole = formatted
        
        return f"{whole}.{decimal.ljust(2, '0')[:2]}"
    
    def clean_date_exact(date_str):
        """Clean date exactly as extracted - reject invalid dates"""
        if not date_str or not str(date_str).strip():
            return ''
        
        cleaned = str(date_str).strip().upper()
        cleaned = cleaned.replace('O', '0')  # Only fix obvious OCR error O->0
        
        # Look for valid month + day combinations
        for month in VALID_MONTHS:
            pattern = rf'{month}(\d{{1,2}})'
            match = re.search(pattern, cleaned)
            if match:
                day_str = match.group(1)
                day_num = int(day_str)
                
                # ONLY accept valid days 01-31 (reject 00)
                if 1 <= day_num <= 31:
                    day = str(day_num).zfill(2)
                    return f"{month}{day}"
        
        return ''  # Return empty if date is invalid
    
    processed_transactions = []
    last_valid_date = ''
    
    for row_idx, row in enumerate(raw_rows):
        # Ensure we have exactly 5 columns
        while len(row) < 5:
            row.append('')
        
        # Extract exactly what was captured in each column
        desc_raw = row[0].strip() if row[0] else ''
        debit_raw = row[1].strip() if row[1] else ''
        credit_raw = row[2].strip() if row[2] else ''
        date_raw = row[3].strip() if row[3] else ''
        balance_raw = row[4].strip() if row[4] else ''
        
        logger.debug(f"Row {row_idx+1} RAW: [{desc_raw}, {debit_raw}, {credit_raw}, {date_raw}, {balance_raw}]")
        
        # Skip header rows
        if (not desc_raw or
            any(keyword in desc_raw.lower() for keyword in ['description', 'cheque', 'debit', 'deposit', 'credit']) or
            any(keyword in date_raw.lower() for keyword in ['date']) or
            any(keyword in balance_raw.lower() for keyword in ['balance'])):
            continue
        
        # Handle Balance Forward
        if any(keyword in desc_raw.lower() for keyword in ['balance forward', 'opening balance']):
            # Use ONLY what was extracted in each column
            bf_date = clean_date_exact(date_raw) or clean_date_exact(balance_raw)
            bf_balance = format_amount_exact(balance_raw)
            
            processed_transactions.append([bf_date, 'Balance Forward', '', '', bf_balance])
            if bf_date:
                last_valid_date = bf_date
            continue
        
        # Process exactly what was extracted in each column
        desc_clean = desc_raw
        debit_clean = format_amount_exact(debit_raw)
        credit_clean = format_amount_exact(credit_raw)
        date_clean = clean_date_exact(date_raw)
        balance_clean = format_amount_exact(balance_raw)
        
        # ONLY fill missing date using last valid date (nothing else)
        if not date_clean and last_valid_date:
            date_clean = last_valid_date
            logger.info(f"Used last valid date for '{desc_clean}': {date_clean}")
        
        # Update last valid date
        if date_clean:
            last_valid_date = date_clean
        
        # Create transaction with EXACTLY what was extracted
        transaction = [date_clean, desc_clean, debit_clean, credit_clean, balance_clean]
        processed_transactions.append(transaction)
        logger.info(f"✅ EXACT Transaction: {transaction}")
    
    logger.info(f"🎯 EXACT PROCESSING COMPLETE: {len(processed_transactions)} transactions")
    
    # Show final results
    logger.info("FINAL EXACT TRANSACTIONS:")
    for i, trans in enumerate(processed_transactions):
        logger.info(f"  {i+1}: {trans}")
    
    return processed_transactions

def process_bmo_bank_statement(raw_rows):
    """
    BMO Bank Statement processor - handles multi-line descriptions and preserves all formatting
    Structure: Date | Description | Debits | Credits | Balance
    """
    logger.info(f"🏦 Processing {len(raw_rows)} BMO Bank rows")
    
    # Debug: Show raw data
    logger.info("🔍 BMO RAW EXTRACTION:")
    for i, row in enumerate(raw_rows):
        logger.info(f"  Row {i+1}: {row}")
    
    def is_valid_date(date_str):
        """Check if string contains valid BMO date format"""
        if not date_str:
            return False
        
        # BMO format: "Nov 30", "Dec 02", etc.
        date_pattern = r'^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}$'
        return bool(re.match(date_pattern, str(date_str).strip()))
    
    def clean_amount(amount_str):
        """Clean amount while preserving negative signs, commas, and decimals"""
        if not amount_str:
            return ''
        
        text = str(amount_str).strip()
        if not text:
            return ''
        
        # Preserve negative signs and remove only unwanted characters
        # Keep: digits, decimal points, commas, negative signs
        cleaned = re.sub(r'[^\d.,-]', '', text)
        
        # Handle negative formatting
        is_negative = '-' in cleaned or text.startswith('(') or text.endswith(')')
        
        # Remove extra dashes and format properly
        cleaned = re.sub(r'[^0-9.,]', '', cleaned)
        
        if cleaned and is_negative and not cleaned.startswith('-'):
            cleaned = '-' + cleaned
        
        return cleaned
    
    processed_transactions = []
    current_transaction = None
    
    for row_idx, row in enumerate(raw_rows):
        # Ensure we have exactly 5 columns for BMO format
        while len(row) < 5:
            row.append('')
        
        date_cell = (row[0] or '').strip()
        desc_cell = (row[1] or '').strip()
        debit_cell = (row[2] or '').strip()
        credit_cell = (row[3] or '').strip()
        balance_cell = (row[4] or '').strip()
        
        logger.debug(f"Row {row_idx+1}: Date='{date_cell}', Desc='{desc_cell}', D='{debit_cell}', C='{credit_cell}', B='{balance_cell}'")
        
        # Skip header rows
        if any(keyword in desc_cell.lower() for keyword in ['description', 'amounts debited', 'amounts credited', 'balance']):
            continue
        if 'date' in date_cell.lower():
            continue
        
        # Skip account info and business name rows
        if any(keyword in desc_cell.lower() for keyword in ['business account', 'account type', 'business name']):
            continue
        
        # Skip completely empty rows
        if not any([date_cell, desc_cell, debit_cell, credit_cell, balance_cell]):
            continue
        
        # Handle opening balance specifically
        if 'opening balance' in desc_cell.lower():
            balance_clean = clean_amount(balance_cell)
            processed_transactions.append([date_cell, 'Opening balance', '', '', balance_clean])
            logger.info(f"Added opening balance: {balance_clean}")
            continue
        
        # Check if this starts a new transaction (has a valid date)
        if is_valid_date(date_cell):
            # Save previous transaction if exists
            if current_transaction:
                # Clean amounts for the completed transaction
                current_transaction[2] = clean_amount(current_transaction[2])  # Debit
                current_transaction[3] = clean_amount(current_transaction[3])  # Credit
                current_transaction[4] = clean_amount(current_transaction[4])  # Balance
                
                processed_transactions.append(current_transaction)
                logger.info(f"Completed transaction: {current_transaction}")
            
            # Start new transaction
            current_transaction = [date_cell, desc_cell, debit_cell, credit_cell, balance_cell]
            logger.info(f"New transaction started: {date_cell} - {desc_cell}")
        
        # Handle description continuation lines (no date, but has description)
        elif current_transaction and desc_cell and not debit_cell and not credit_cell and not balance_cell:
            # This is a continuation of the description
            if current_transaction[1]:
                current_transaction[1] += ' ' + desc_cell
            else:
                current_transaction[1] = desc_cell
            logger.info(f"Description continued: {current_transaction[1]}")
        
        # Handle rows with amounts but no date (could be amounts for current transaction)
        elif current_transaction and (debit_cell or credit_cell or balance_cell):
            # Update amounts if they're missing in current transaction
            if debit_cell and not current_transaction[2]:
                current_transaction[2] = debit_cell
            if credit_cell and not current_transaction[3]:
                current_transaction[3] = credit_cell
            if balance_cell and not current_transaction[4]:
                current_transaction[4] = balance_cell
            logger.info(f"Amounts updated: D={current_transaction[2]}, C={current_transaction[3]}, B={current_transaction[4]}")
        
        # Standalone transaction (no date but has description and amounts)
        elif desc_cell and (debit_cell or credit_cell or balance_cell):
            # Save previous if exists
            if current_transaction:
                current_transaction[2] = clean_amount(current_transaction[2])
                current_transaction[3] = clean_amount(current_transaction[3])
                current_transaction[4] = clean_amount(current_transaction[4])
                processed_transactions.append(current_transaction)
                current_transaction = None
            
            # Add standalone transaction
            standalone = ['', desc_cell, clean_amount(debit_cell), clean_amount(credit_cell), clean_amount(balance_cell)]
            processed_transactions.append(standalone)
            logger.info(f"Standalone transaction: {standalone}")
    
    # Don't forget the last transaction
    if current_transaction:
        current_transaction[2] = clean_amount(current_transaction[2])
        current_transaction[3] = clean_amount(current_transaction[3])
        current_transaction[4] = clean_amount(current_transaction[4])
        processed_transactions.append(current_transaction)
        logger.info(f"Final transaction: {current_transaction}")
    
    logger.info(f"🎯 BMO PROCESSING COMPLETE: {len(processed_transactions)} transactions")
    
    # Show final results
    logger.info("FINAL BMO TRANSACTIONS:")
    for i, trans in enumerate(processed_transactions):
        logger.info(f"  {i+1}: {trans}")
    
    return processed_transactions

def process_scotia_cc(rows):
    """Scotia Credit Card processor"""
    txns = []
    i = 0
    while i < len(rows):
        row = rows[i]
        cells = [ (c or "").strip() for c in row ]
        
        if len(cells) > 3 and cells[3].startswith("Current period totals"):
            parts = (cells[4] or "").split()
            debit  = parts[0] if len(parts)>0 else ""
            credit = parts[1] if len(parts)>1 else ""
            txns.append(["", "Current period totals:", debit, credit])
            i += 1
            continue
        
        if re.match(r"^\d+(\.\d+)?$", cells[4]):
            date = ""
            if i+1 < len(rows) and re.match(r"^[A-Za-z]{3}\.\s*\d{1,2},\s*\d{4}", rows[i+1][0] or ""):
                date = rows[i+1][0].strip()
            mid = ""
            if i+2 < len(rows) and re.match(r"^[\d\*\-]+$", rows[i+2][0] or ""):
                mid = rows[i+2][0].strip()
            desc = " ".join(filter(None, [cells[0], cells[1], mid]))
            txns.append([date, desc, cells[4], ""])
        i += 1

    return txns

# Load column presets
def load_column_presets():
    presets = {}
    try:
        with open('column_presets.json', 'r') as f:
            data = json.load(f)
        for key, value in data.items():
            if not isinstance(value, list) or key.startswith('_'):
                continue
            bounds = [float(v) for v in value]
            if bounds[0] != 0.0:
                bounds.insert(0, 0.0)
            if bounds[-1] != 1.0:
                bounds.append(1.0)
            presets[key.lower()] = bounds
    except Exception as e:
        logger.error(f"Failed to load column_presets.json: {e}")
    if not presets:
        presets['default'] = [0.0, 1.0]
    return presets

COLUMN_PRESETS = load_column_presets()

def group_words_into_rows(words, y_tolerance=3):
    """Cluster words into rows"""
    if not words:
        return []
    
    words.sort(key=lambda w: (w['top'], w['x0']))
    rows = []
    current_row = []
    current_y = None
    
    for word in words:
        y_pos = round(word['top'] / y_tolerance) * y_tolerance
        
        if current_y is None or abs(y_pos - current_y) <= y_tolerance:
            current_row.append(word)
            current_y = y_pos
        else:
            if current_row:
                rows.append(sorted(current_row, key=lambda x: x['x0']))
            current_row = [word]
            current_y = y_pos
    
    if current_row:
        rows.append(sorted(current_row, key=lambda x: x['x0']))
    
    return rows

def extract_cells_from_row(word_row, boundaries, page_width):
    """Extract cells using column boundaries"""
    num_columns = len(boundaries) - 1
    cells = [''] * num_columns
    
    for word in word_row:
        word_center = (word['x0'] + word['x1']) / 2
        
        for col_idx in range(num_columns):
            left_boundary = boundaries[col_idx] * page_width
            right_boundary = boundaries[col_idx + 1] * page_width
            
            if left_boundary <= word_center < right_boundary:
                if cells[col_idx]:
                    cells[col_idx] += ' '
                cells[col_idx] += word['text']
                break
    
    return [cell.strip() for cell in cells]

@app.route('/extract-table', methods=['POST'])
def extract_table():
    try:
        layout_key = request.form.get('layout_key', '').lower().strip()
        manual_boundaries = request.form.get('boundaries_x')
        image_file = request.files.get('image')
        
        if not image_file:
            return jsonify(error='No image file provided'), 400

        image_bytes = image_file.read()
        image = Image.open(io.BytesIO(image_bytes))
        page_width, page_height = image.size

        # Extract text - try pdfplumber first, then OCR
        words = []
        
        try:
            pdf_buffer = io.BytesIO()
            image.convert('RGB').save(pdf_buffer, format='PDF')
            pdf_buffer.seek(0)
            
            with pdfplumber.open(pdf_buffer) as pdf_doc:
                if pdf_doc.pages:
                    words = pdf_doc.pages[0].extract_words()
                    logger.info(f"pdfplumber extracted {len(words)} words")
        except Exception as e:
            logger.warning(f"pdfplumber failed: {e}")
        
        if not words:
            logger.info("Using OCR fallback")
            words = extract_words_with_better_ocr(image)

        if not words:
            return jsonify(error='No text found in image'), 400

        # Group words into rows
        text_rows = group_words_into_rows(words)
        logger.info(f"Grouped into {len(text_rows)} rows")
        
        # Determine column boundaries
        if manual_boundaries:
            try:
                boundaries = [float(x) for x in json.loads(manual_boundaries)]
            except:
                return jsonify(error='Invalid manual boundaries format'), 400
        else:
            if layout_key in COLUMN_PRESETS:
                boundaries = COLUMN_PRESETS[layout_key]
            else:
                # Default boundaries for unknown layouts
                boundaries = [0, 0.08, 0.60, 0.75, 0.87, 1.0]

        logger.info(f"Using boundaries: {boundaries}")

        # Extract raw table data
        raw_table = []
        for row_idx, row in enumerate(text_rows):
            cells = extract_cells_from_row(row, boundaries, page_width)
            if any(cells):
                raw_table.append(cells)

        logger.info(f"Extracted {len(raw_table)} raw rows")
        
        # Show raw extraction for debugging
        logger.info("🔍 RAW EXTRACTION DEBUG:")
        logger.info(f"Total raw rows: {len(raw_table)}")
        for i, row in enumerate(raw_table[:10]):
            logger.info(f"Raw row {i+1}: {row}")

        # Apply bank-specific processing
        if layout_key == 'scotia-bank-statement':
            final_table = process_scotia_exact_columns(raw_table)
            processing_method = 'scotia_bank_statement'
        elif layout_key == 'rbc-chequing-statement':
            final_table = process_rbc_chequing_statement_fixed(raw_table)
            processing_method = 'rbc_chequing_statement_fixed'
        elif layout_key == 'scotia-cc':
            final_table = raw_table
            processing_method = 'scotia_credit_card'
        elif layout_key == 'cibc-chequing-statement':
            final_table = process_cibc_chequing_statement(raw_table)
            processing_method = 'cibc_chequing_statement'
        elif layout_key == 'td-bank-statement':
            final_table = process_td_bank_statement_aggressive(raw_table)
            processing_method = 'td_bank_statement_fixed'
        elif layout_key == 'bmo-bank-statement':
            final_table = process_bmo_bank_statement(raw_table)
            processing_method = 'bmo_bank_statement'
        else:
            final_table = raw_table
            processing_method = 'raw_extraction'

        logger.info(f"Final processing: {processing_method}")
        logger.info(f"Final table rows: {len(final_table)}")
        
        # Show final result
        logger.info("Final result (first 5 rows):")
        for i, row in enumerate(final_table[:5]):
            logger.info(f"Final row {i+1}: {row}")

        return jsonify(
            rows=final_table,
            boundaries=boundaries,
            layout=layout_key,
            total_rows=len(final_table),
            method=processing_method,
            debug_info={
                'page_width': page_width,
                'page_height': page_height,
                'pixel_boundaries': [b * page_width for b in boundaries],
                'raw_rows': len(raw_table),
                'text_rows': len(text_rows)
            }
        )
    except Exception as e:
        logger.error(f"Error in extract_table: {str(e)}")
        return jsonify(error=f'Server error: {str(e)}'), 500

@app.route('/debug-words', methods=['POST'])
def debug_words():
    """Debug endpoint to analyze word positions"""
    try:
        image_file = request.files.get('image')
        if not image_file:
            return jsonify(error='No image file provided'), 400

        image_bytes = image_file.read()
        image = Image.open(io.BytesIO(image_bytes))
        page_width, page_height = image.size

        # Extract words
        words = []
        try:
            pdf_buffer = io.BytesIO()
            image.convert('RGB').save(pdf_buffer, format='PDF')
            pdf_buffer.seek(0)
            
            with pdfplumber.open(pdf_buffer) as pdf_doc:
                if pdf_doc.pages:
                    words = pdf_doc.pages[0].extract_words()
        except:
            pass
        
        if not words:
            words = extract_words_with_better_ocr(image)

        # Group into rows
        text_rows = group_words_into_rows(words)
        
        # Debug output
        logger.info("WORD POSITION ANALYSIS")
        logger.info(f"Page dimensions: {page_width} x {page_height}")
        logger.info(f"Total words: {len(words)}")
        logger.info(f"Total rows: {len(text_rows)}")

        return jsonify(
            page_width=page_width,
            page_height=page_height,
            total_words=len(words),
            total_rows=len(text_rows),
            message="Check server console for detailed word positions"
        )
        
    except Exception as e:
        logger.error(f"Debug words error: {str(e)}")
        return jsonify(error=f'Debug error: {str(e)}'), 500

@app.route('/templates')
def get_templates():
    return jsonify(list(COLUMN_PRESETS.keys()))

@app.route('/')
def index():
    return send_file('index.html')

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5001, debug=True)